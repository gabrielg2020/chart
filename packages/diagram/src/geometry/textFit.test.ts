import { Shapes } from '@chart/catalogue';
import { describe, expect, it } from 'vitest';
import { createNode } from '../model/create.ts';
import { nodeTextLayout } from './nodeText.ts';
import { layoutTable } from './table.ts';
import { newNodeSizeForText, nodeSizeForText } from './textFit.ts';

describe('nodeSizeForText', () => {
	it.each([
		['short rows', 'users\nid: uuid\nemail: text'],
		['a wide row without a type', 'users\nid: uuid\nprimary key over account and region'],
		['a wide title', 'a table with quite a long name for what it holds\nid: uuid'],
		['a wide type', 'users\nid: character varying with a limit of two hundred'],
	])('shows all of a table with %s', (_name, text) => {
		const node = createNode({ shape: 'general.table', text, width: 60, height: 40 });
		const table = { ...node, ...nodeSizeForText(node) };
		const { title, rows } = layoutTable(table, nodeTextLayout(table).font);
		const shown = [
			title,
			...rows.map(({ name, detail }) => (detail ? `${name}: ${detail}` : name)),
		];
		expect(shown.join('\n')).toBe(text);
	});

	it('never makes a shape smaller', () => {
		const node = createNode({ shape: 'general.rectangle', text: 'Hi', width: 400, height: 300 });
		expect(nodeSizeForText(node)).toEqual({ width: 400, height: 300 });
	});
});

describe('newNodeSizeForText', () => {
	function linesIn(shape: string, text: string): string[] {
		const node = createNode({ shape, text });
		return [...nodeTextLayout({ ...node, ...newNodeSizeForText(node) }).lines];
	}

	it('widens a shape a little rather than leave a short word on the last line', () => {
		const text = 'Which colour was it?';
		const node = createNode({ shape: 'general.process', text });
		expect(nodeTextLayout({ ...node, ...nodeSizeForText(node) }).lines).toHaveLength(2);
		expect(linesIn('general.process', text)).toEqual([text]);
		expect(newNodeSizeForText(node).width).toBeLessThanOrEqual(node.width + 40);
	});

	it('looks at every line that was typed', () => {
		expect(linesIn('general.process', 'Lambda\nchecks which size it is')).toEqual([
			'Lambda',
			'checks which size it is',
		]);
	});

	it.each([
		['text that wraps evenly', 'general.process', 'Update the leaderboard'],
		['text that fits already', 'general.process', 'Store photo'],
		['a paragraph in a note', 'general.note', 'Ask the team which size it was, and why so'],
		['the text under an icon', 'aws.lambda', 'checks every order that comes in for a gift or two'],
	])('keeps the usual size for %s', (_name, shape, text) => {
		const node = createNode({ shape, text });
		expect(newNodeSizeForText(node)).toEqual(nodeSizeForText(node));
	});

	it('stays near the usual width when no width will do', () => {
		const text = 'Checks the waitlist signature, then forwards the request to the right region';
		for (const { id, kind } of Shapes) {
			if (kind !== 'shape' || id === 'general.text') continue;
			const node = createNode({ shape: id, text });
			const [usual, roomier] = [nodeSizeForText(node), newNodeSizeForText(node)];
			expect(roomier.width, id).toBeGreaterThanOrEqual(usual.width);
			expect(roomier.width, id).toBeLessThanOrEqual(usual.width + 80);
		}
	});

	it('keeps lines as they were typed', () => {
		const text = '5. TestFlight, on the\nphones of the founders';
		expect(linesIn('general.process', text)).toEqual(text.split('\n'));
		expect(linesIn('general.terminator', text)).toEqual(text.split('\n'));
	});

	it('widens a start or end shape rather than make it tall', () => {
		const node = createNode({ shape: 'general.terminator', text: 'First question left to answer' });
		expect(newNodeSizeForText(node).height).toBe(node.height);
	});

	it('puts a heading on one line, however long it is', () => {
		const heading = 'What happens from the moment an order arrives until it is delivered';
		expect(linesIn('general.text', heading)).toEqual([heading]);
	});
});
