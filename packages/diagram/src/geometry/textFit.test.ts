import { describe, expect, it } from 'vitest';
import { createNode } from '../model/create.ts';
import { nodeTextLayout } from './nodeText.ts';
import { layoutTable } from './table.ts';
import { nodeSizeForText } from './textFit.ts';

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
