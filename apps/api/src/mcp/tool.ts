import type { Actor, Chart } from '@chart/contract';
import type { Id, Page } from '@chart/diagram';
import type { z } from 'zod';
import type { ChartService } from '../services/charts.ts';
import { NotFoundError } from '../utils/errors.ts';

export interface PictureOptions {
	theme: 'light' | 'dark';
	/** Only the area around these, when given. */
	around?: readonly string[];
}

export interface ToolContext {
	charts: ChartService;
	actor: Actor;
	publicUrl: string;
	drawPicture(page: Page, options: PictureOptions): Promise<Uint8Array>;
}

export interface ToolAnswer {
	text: string;
	/** A PNG. */
	picture?: Uint8Array;
}

interface ToolDescription {
	name: string;
	title: string;
	description: string;
	/** Tools that write are not offered to a read-only connection. */
	writes: boolean;
	/** Set when a change replaces or removes work rather than adding to it. */
	destructive?: boolean;
}

export interface Tool<Input extends z.ZodObject = z.ZodObject> extends ToolDescription {
	input: Input;
	run(input: z.output<Input>, context: ToolContext): Promise<ToolAnswer> | ToolAnswer;
}

/** Keeps the input type for the handler, then lets tools of every shape share one list. */
export function defineTool<Input extends z.ZodObject>(tool: Tool<Input>): Tool {
	return tool as unknown as Tool;
}

/** Agents only work with charts that are in use. What is in the bin is the owner's to look at. */
export function openChart({ charts }: Pick<ToolContext, 'charts'>, id: Id): Chart {
	const chart = charts.get(id);
	if (chart.deletedAt !== null) {
		throw new NotFoundError(
			`Chart ${id} is in the bin`,
			'That chart is in the bin. Only the owner can bring it back.',
		);
	}
	return chart;
}

/** Agents see page names more readily than ids, so either will do. */
export function findPage(chart: Chart, page: string | undefined): Page {
	const { pages } = chart.document;
	if (page === undefined) return pages[0] as Page;
	const wanted = page.toLowerCase();
	const found =
		pages.find((each) => each.id === page) ??
		pages.find((each) => each.name.toLowerCase() === wanted);
	if (found) return found;
	const names = pages.map((each) => `"${each.name}" (${each.id})`).join(', ');
	throw new NotFoundError(
		`No page ${page} in chart ${chart.id}`,
		`This chart has no page "${page}". It has ${names}.`,
	);
}

export function countOf(count: number, thing: string): string {
	return `${count} ${thing}${count === 1 ? '' : 's'}`;
}
