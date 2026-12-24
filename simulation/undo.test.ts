import {
	type ChartDocument,
	createDocument,
	createPage,
	type Id,
	newId,
	type Page,
} from '@chart/diagram';
import { expect, it, vi } from 'vitest';
import { firstDifference } from './compare.ts';
import { Diary } from './Diary.ts';
import { inSimulatedTime, Random } from './Random.ts';
import { RandomEdits } from './RandomEdits.ts';
import { SimulatedServer } from './SimulatedServer.ts';
import { GoodNetwork, SimulatedTab } from './SimulatedTab.ts';
import { problemsBySeed } from './seeds.ts';

interface Scenario {
	/** An agent draws on a page of its own meanwhile. */
	hasAgent: boolean;
	/** Now and then several changes in a row count as one step, as a slider makes them. */
	hasMergedSteps: boolean;
}

const usualRuns = 25;
const steps = 60;
const agentPageId = 'agent';

/** Everything but what is on the agent's page, which undoing here must leave alone. */
interface OwnPart {
	order: Id[];
	pages: Page[];
}

function ownPart({ pages }: ChartDocument): OwnPart {
	return {
		order: pages.map((page) => page.id),
		pages: pages.filter((page) => page.id !== agentPageId),
	};
}

/** Somebody who draws, remembers what every step looked like, and goes back and forward again. */
class UndoSession {
	private readonly server: SimulatedServer;
	private readonly tab: SimulatedTab;
	private readonly edits: RandomEdits;
	/** The chart after each step that can be undone, starting with the untouched one. */
	private readonly looks: OwnPart[];

	constructor(
		private readonly random: Random,
		private readonly scenario: Scenario,
	) {
		const pages = [createPage({ id: 'own' }), createPage({ id: agentPageId, name: 'Agent' })];
		const diary = new Diary();
		this.edits = new RandomEdits(random, [agentPageId]);
		this.server = new SimulatedServer(createDocument(pages), (notes) => diary.excuse(notes));
		this.tab = new SimulatedTab({
			name: 'tab',
			server: this.server,
			random,
			edits: this.edits,
			diary,
			network: GoodNetwork,
		});
		this.looks = [this.look];
	}

	async run(): Promise<string[]> {
		try {
			for (let step = 0; step < steps; step++) await this.work();
			const problem = (await this.undoAll()) ?? (await this.redoAll());
			await vi.advanceTimersByTimeAsync(20_000);
			const { document, title } = this.server.chart;
			return [
				...(problem ? [problem] : []),
				...this.server.problems,
				...this.tab.problemsAgainst(document, title),
			];
		} finally {
			this.tab.store.actions.dispose();
			this.server.close();
		}
	}

	private get look(): OwnPart {
		return ownPart(this.tab.document);
	}

	private async work(): Promise<void> {
		await vi.advanceTimersByTimeAsync(this.random.between(0, 300));
		if (this.scenario.hasAgent && this.random.chance(0.3)) this.workAsAgent();
		this.stayOffAgentPage();
		if (this.scenario.hasMergedSteps && this.random.chance(0.3)) this.slide();
		else if (this.random.chance(0.2)) this.changePages();
		else this.tab.store.actions.change((page) => this.edits.editPage(page));
		this.remember();
	}

	private stayOffAgentPage(): void {
		const { pageId, document } = this.tab.store.getState();
		const own = document.pages.find((page) => page.id !== agentPageId);
		if (pageId === agentPageId && own) this.tab.store.actions.setPage(own.id);
	}

	private workAsAgent(): void {
		const drawn = new RandomEdits(this.random);
		this.server.editAsAgent((document) => ({
			...document,
			pages: document.pages.map((page) => (page.id === agentPageId ? drawn.editPage(page) : page)),
		}));
	}

	private changePages(): void {
		this.tab.store.actions.changeDocument((document) => this.edits.editPages(document));
	}

	/** Changes that cancel each other out would leave a step that shows nothing, so one always shows. */
	private slide(): void {
		const mergeKey = newId();
		for (let move = 0; move < 4; move++) {
			this.tab.store.actions.change((page) => this.edits.editPage(page), { mergeKey });
		}
		this.tab.store.actions.change((page) => ({ ...page, name: `Slid ${mergeKey}` }), { mergeKey });
	}

	private remember(): void {
		const { look } = this;
		if (firstDifference(look, this.looks.at(-1))) this.looks.push(look);
	}

	private async undoAll(): Promise<string | null> {
		for (let index = this.looks.length - 2; index >= 0; index--) {
			const problem = await this.step('undo', index);
			if (problem) return problem;
		}
		return this.tab.store.getState().canUndo ? 'there is more to undo than was done' : null;
	}

	private async redoAll(): Promise<string | null> {
		for (let index = 1; index < this.looks.length; index++) {
			const problem = await this.step('redo', index);
			if (problem) return problem;
		}
		return this.tab.store.getState().canRedo ? 'there is more to redo than was undone' : null;
	}

	private async step(way: 'undo' | 'redo', index: number): Promise<string | null> {
		if (this.scenario.hasAgent && this.random.chance(0.2)) this.workAsAgent();
		await vi.advanceTimersByTimeAsync(this.random.between(0, 100));
		this.tab.store.actions[way]();
		const difference = firstDifference(this.look, this.looks[index]);
		return difference ? `${way} to step ${index}: ${difference}` : null;
	}
}

const scenarios: Record<string, Scenario> = {
	'somebody draws alone': { hasAgent: false, hasMergedSteps: false },
	'an agent draws as well': { hasAgent: true, hasMergedSteps: false },
	'some steps are merged': { hasAgent: true, hasMergedSteps: true },
};

it.each(Object.entries(scenarios))('undo and redo restore every step when %s', async (_, how) => {
	const check = (seed: number): Promise<string[]> => {
		const random = new Random(seed);
		return inSimulatedTime(random, () => new UndoSession(random, how).run());
	};
	expect(await problemsBySeed(usualRuns, check)).toEqual([]);
});
