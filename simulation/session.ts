import { type ChartDocument, createDocument, createNode, createPage } from '@chart/diagram';
import { vi } from 'vitest';
import { faultsIn } from './compare.ts';
import { Diary, DiaryPageId } from './Diary.ts';
import { inSimulatedTime, Random } from './Random.ts';
import { RandomEdits } from './RandomEdits.ts';
import { SimulatedServer } from './SimulatedServer.ts';
import { GoodNetwork, type Network, SimulatedTab } from './SimulatedTab.ts';

/** What may go wrong while people draw. Everything but the counts is a likelihood at each step. */
export interface SessionOptions {
	steps: number;
	network: Partial<Network>;
	agentEdits: number;
	/** A tab loses its live events for a few seconds. */
	dropped: number;
	/** A tab loses its network for a minute or two, while whoever is there carries on. */
	offline: number;
	restarts: number;
	/** The server is put back to an older copy of its database. */
	goesBack: number;
	/** Somebody makes a change that the server refuses. */
	refusals: number;
	/** The chart is put in the bin for a few seconds. */
	binned: number;
	renames: number;
	/** Somebody goes elsewhere in the app and opens the chart again. */
	leaves: number;
	/** Shapes on a page that is moved about as a whole, for changes too large for one batch. */
	crowd: number;
	/** For anything a tab can only find out by connecting again. */
	reconnectsAtEnd: boolean;
}

const usual: SessionOptions = {
	steps: 120,
	network: {},
	agentEdits: 0.25,
	dropped: 0,
	offline: 0,
	restarts: 0,
	goesBack: 0,
	refusals: 0,
	binned: 0,
	renames: 0,
	leaves: 0,
	crowd: 0,
	reconnectsAtEnd: false,
};

const tabCount = 3;
const crowdPageId = 'crowd';
const longestOfflineInMs = 120_000;
/** Somebody may only just have gone offline, and what they left behind is tried again every ten seconds. */
const longEnoughToSettleInMs = longestOfflineInMs + 30_000;

function firstDocument(crowd: number): ChartDocument {
	const nodes = Array.from({ length: crowd }, (_, index) =>
		createNode({ id: `c${index}`, shape: 'aws.lambda', x: (index % 40) * 150, y: index * 5 }),
	);
	const crowdPage = createPage({
		id: crowdPageId,
		name: 'Crowd',
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
	});
	return createDocument([
		createPage({ id: 'first' }),
		createPage({ id: DiaryPageId, name: 'Diary' }),
		...(crowd > 0 ? [crowdPage] : []),
	]);
}

/** Three tabs and an agent on one chart, for a while, with everything that may go wrong. */
class Session {
	private readonly options: SessionOptions;
	private readonly diary = new Diary();
	private readonly edits: RandomEdits;
	private readonly server: SimulatedServer;
	private readonly tabs: SimulatedTab[];
	private readonly leftTabs: SimulatedTab[] = [];
	private readonly problems: string[] = [];
	private tabsOpened = 0;

	constructor(
		private readonly random: Random,
		options: Partial<SessionOptions>,
	) {
		this.options = { ...usual, ...options };
		this.edits = new RandomEdits(random, [DiaryPageId, crowdPageId]);
		this.server = new SimulatedServer(firstDocument(this.options.crowd), (notes) =>
			this.diary.excuse(notes),
		);
		this.tabs = Array.from({ length: tabCount }, () => this.openTab());
	}

	async run(): Promise<string[]> {
		try {
			for (let step = 0; step < this.options.steps && this.problems.length === 0; step++) {
				await this.pause();
				this.drawSomething();
				this.disturb();
				this.checkSoundness(step);
			}
			await this.settle();
			return [...this.problems, ...this.server.problems, ...this.finalProblems()];
		} finally {
			for (const tab of [...this.tabs, ...this.leftTabs]) tab.store.actions.dispose();
			this.server.close();
		}
	}

	private openTab(): SimulatedTab {
		this.tabsOpened += 1;
		return new SimulatedTab({
			name: `tab ${this.tabsOpened}`,
			server: this.server,
			random: this.random,
			edits: this.edits,
			diary: this.diary,
			network: { ...GoodNetwork, ...this.options.network },
		});
	}

	private async pause(): Promise<void> {
		const longest = this.random.chance(0.7) ? 60 : 1_200;
		await vi.advanceTimersByTimeAsync(this.random.between(0, longest));
	}

	private drawSomething(): void {
		if (this.random.chance(this.options.agentEdits)) this.server.editAsAgent(this.agentEdit());
		else if (this.options.crowd > 0 && this.random.chance(0.4)) this.someTab().nudge(crowdPageId);
		else this.someTab().act();
	}

	private agentEdit(): (document: ChartDocument) => ChartDocument {
		return this.random.chance(0.12)
			? (document) => this.edits.editPages(document)
			: (document) => this.edits.editSomePage(document);
	}

	private someTab(): SimulatedTab {
		return this.random.pick(this.tabs);
	}

	private disturb(): void {
		const { dropped, offline, restarts, goesBack, refusals, binned, renames, leaves } =
			this.options;
		if (this.random.chance(dropped)) this.interrupt(this.someTab(), 'disconnect', 6_000);
		if (this.random.chance(offline))
			this.interrupt(this.someTab(), 'goOffline', longestOfflineInMs);
		if (this.random.chance(restarts)) this.restartServer(() => this.server.restart());
		if (this.random.chance(goesBack)) this.restartServer(() => this.server.goBack());
		if (this.random.chance(goesBack * 2)) this.server.backUp();
		if (this.random.chance(refusals)) this.someTab().breakRule();
		if (this.random.chance(binned)) this.useBin();
		if (this.random.chance(renames)) this.server.rename(`Title ${this.random.whole(0, 999)}`);
		if (this.random.chance(leaves)) this.leaveAndReturn();
	}

	private interrupt(tab: SimulatedTab, how: 'disconnect' | 'goOffline', longest: number): void {
		tab[how]();
		this.later(longest, () => tab.connect());
	}

	private restartServer(restart: () => void): void {
		for (const tab of this.tabs) tab.disconnect();
		restart();
		for (const tab of this.tabs) this.later(3_000, () => tab.connect());
	}

	private useBin(): void {
		this.server.moveToBin();
		this.later(5_000, () => this.server.restoreFromBin());
	}

	private leaveAndReturn(): void {
		const at = this.random.whole(0, this.tabs.length - 1);
		const tab = this.tabs[at] as SimulatedTab;
		tab.leave();
		this.leftTabs.push(tab);
		this.tabs[at] = this.openTab();
	}

	private later(longest: number, work: () => void): void {
		setTimeout(work, this.random.between(100, longest));
	}

	private checkSoundness(step: number): void {
		const [stored] = faultsIn(this.server.chart.document);
		if (stored) this.problems.push(`step ${step}, the stored chart: ${stored}`);
		for (const [index, tab] of this.tabs.entries()) {
			const [shown] = faultsIn(tab.document);
			if (shown) this.problems.push(`step ${step}, tab ${index + 1}: ${shown}`);
		}
	}

	private async settle(): Promise<void> {
		for (const tab of [...this.tabs, ...this.leftTabs]) {
			tab.network = GoodNetwork;
			tab.finishDragging(false);
		}
		await vi.advanceTimersByTimeAsync(longEnoughToSettleInMs);
		if (!this.options.reconnectsAtEnd) return;
		for (const tab of this.tabs) {
			tab.disconnect();
			tab.connect();
		}
		await vi.advanceTimersByTimeAsync(longEnoughToSettleInMs);
	}

	private finalProblems(): string[] {
		const { document, title } = this.server.chart;
		const unsaved = this.leftTabs.some((tab) => tab.store.actions.hasUnsavedChanges());
		return [
			...this.tabs.flatMap((tab) => tab.problemsAgainst(document, title)),
			...(unsaved ? ['a tab that was left never saved its changes'] : []),
			...this.diary.problems(document),
		];
	}
}

/** Plays out one session, and lists everything that should not have happened. */
export function runSession(seed: number, options: Partial<SessionOptions>): Promise<string[]> {
	const random = new Random(seed);
	return inSimulatedTime(random, () => new Session(random, options).run());
}
