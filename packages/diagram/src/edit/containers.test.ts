import { describe, expect, it } from 'vitest';
import { nodeOuterRect } from '../geometry/bounds.ts';
import { addEdge, addNode, patchEdges, patchNodes, removeElements } from './change.ts';
import { dissolveContainers, fitContainer, placeInContainers } from './containers.ts';
import { moveElements } from './move.ts';
import { box, edgeIn, frame, line, nodeIn, pageOf, placeOf } from './testing.ts';

const nested = pageOf(
	[
		frame('vpc', [0, 0, 600, 400]),
		frame('subnet', [50, 50, 200, 200], { parentId: 'vpc' }),
		box('api', [100, 100, 50, 50], { parentId: 'subnet' }),
		box('db', [700, 100, 50, 50]),
	],
	[line('l', 'api', 'db'), line('m', 'subnet', 'db')],
);

describe('placeInContainers', () => {
	it('puts a shape in the deepest container under its centre, and takes it out again', () => {
		const inside = placeInContainers(moveElements(nested, ['db'], { x: -630, y: 80 }), ['db']);
		expect(nodeIn(inside, 'db').parentId).toBe('subnet');
		const outside = placeInContainers(moveElements(inside, ['db'], { x: 630, y: 0 }), ['db']);
		expect(nodeIn(outside, 'db').parentId).toBeNull();
	});

	it('keeps the contents of a selected container where they are', () => {
		const spread = moveElements(nested, ['api'], { x: 500, y: 0 });
		const next = placeInContainers(spread, ['subnet', 'api', 'vpc']);
		expect(next).toBe(spread);
	});

	it('never nests a container in its own contents or in one of the same size', () => {
		const page = pageOf([
			frame('small', [0, 0, 100, 100]),
			frame('large', [0, 0, 300, 300], { parentId: 'small' }),
			frame('twin', [10, 10, 300, 300]),
		]);
		const next = placeInContainers(page, ['small']);
		expect(nodeIn(next, 'small').parentId).toBe('twin');
		expect(nodeIn(placeInContainers(page, ['twin']), 'twin').parentId).toBeNull();
	});

	it('picks the container drawn on top when two overlap', () => {
		const page = pageOf([
			frame('under', [0, 0, 300, 300], { z: 5 }),
			frame('over', [0, 0, 300, 300], { z: 9 }),
			box('a', [100, 100, 20, 20]),
		]);
		expect(nodeIn(placeInContainers(page, ['a']), 'a').parentId).toBe('over');
	});
});

describe('removing', () => {
	it('removes a container with its contents and their lines', () => {
		const next = removeElements(nested, ['vpc']);
		expect(Object.keys(next.nodes)).toEqual(['db']);
		expect(next.edges).toEqual({});
	});

	it('leaves locked contents behind in the container above', () => {
		const page = pageOf([
			...Object.values(nested.nodes).filter((node) => node.id !== 'api'),
			box('kept', [100, 100, 50, 50], { parentId: 'subnet', locked: true }),
		]);
		const next = removeElements(page, ['subnet']);
		expect(nodeIn(next, 'kept').parentId).toBe('vpc');
		expect(removeElements(page, ['kept', 'gone'])).toBe(page);
	});

	it('dissolves a frame and keeps what it held', () => {
		const next = dissolveContainers(nested, ['subnet', 'db']);
		expect(nodeIn(next, 'api').parentId).toBe('vpc');
		expect(Object.keys(next.nodes)).toEqual(['vpc', 'api', 'db']);
		expect(Object.keys(next.edges)).toEqual(['l']);
	});
});

describe('fitContainer', () => {
	it('wraps the contents with room for the title and the text under a picture', () => {
		const page = pageOf([
			frame('vpc', [0, 0, 900, 900]),
			box('user', [200, 200, 60, 60], {
				shape: 'general.person',
				text: 'Customer',
				parentId: 'vpc',
			}),
		]);
		const next = fitContainer(page, 'vpc');
		const label = nodeOuterRect(nodeIn(next, 'user'));
		const [x, y, width, height] = placeOf(next, 'vpc');
		expect(label.height).toBeGreaterThan(60);
		expect(label.y - y).toBeGreaterThanOrEqual(24 + 30);
		expect(label.x - x).toBeCloseTo(24, 1);
		expect(x + width - (label.x + label.width)).toBeCloseTo(24, 1);
		expect(y + height - (label.y + label.height)).toBeCloseTo(24, 1);
		expect(fitContainer(next, 'vpc')).toBe(next);
	});

	it('leaves an empty or locked container alone', () => {
		expect(fitContainer(nested, 'db')).toBe(nested);
		const locked = patchNodes(nested, ['vpc'], { locked: true });
		expect(fitContainer(locked, 'vpc')).toBe(locked);
	});
});

describe('patching and adding', () => {
	it('merges styles and properties, and null removes a field', () => {
		const page = pageOf([
			box('a', [0, 0, 10, 10], { style: { fill: 'red', bold: true }, properties: { team: 'x' } }),
			box('b', [0, 0, 10, 10], { locked: true }),
		]);
		const patch = { style: { fill: null, italic: true }, properties: { team: null, env: 'dev' } };
		const next = patchNodes(page, ['a', 'b'], patch);
		expect(nodeIn(next, 'a')).toMatchObject({
			style: { bold: true, italic: true },
			properties: { env: 'dev' },
		});
		expect(nodeIn(next, 'a').style).not.toHaveProperty('fill');
		expect(next.nodes.b).toBe(page.nodes.b);
		expect(patchNodes(next, ['a'], { style: { fill: null, italic: true } })).toBe(next);
	});

	it('ignores a parent or an end that cannot be', () => {
		expect(patchNodes(nested, ['vpc'], { parentId: 'subnet' })).toBe(nested);
		expect(patchNodes(nested, ['db'], { parentId: 'gone' })).toBe(nested);
		const end = { type: 'node', nodeId: 'gone', side: 'auto', offset: null } as const;
		const next = patchEdges(nested, ['l'], { target: end, text: 'reads' });
		expect(edgeIn(next, 'l')).toEqual({ ...edgeIn(nested, 'l'), text: 'reads' });
	});

	it('adds on top, in the container underneath or the one that was named', () => {
		const top = box('top', [500, 300, 40, 40], { z: 7 });
		const page = addNode(addNode(nested, top), box('a', [110, 110, 40, 40]));
		expect(nodeIn(page, 'top').parentId).toBe('vpc');
		expect(nodeIn(page, 'a')).toMatchObject({ parentId: 'subnet', z: 2 });
		const named = addNode(nested, box('far', [900, 900, 40, 40], { parentId: 'vpc' }));
		expect(nodeIn(named, 'far').parentId).toBe('vpc');
		expect(addNode(nested, box('db', [0, 0, 40, 40]))).toBe(nested);
		expect(addEdge(nested, line('n', 'api', 'gone'))).toBe(nested);
	});
});
