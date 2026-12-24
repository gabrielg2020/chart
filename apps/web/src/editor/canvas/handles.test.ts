import { describe, expect, it } from 'vitest';
import { connectableAt, openSides } from './handles.ts';
import { box, container, pageOf } from './testPages.ts';

const page = pageOf([
	container('subnet', 0, 0),
	// Its bottom connection point lies just outside the subnet.
	box('db', 100, 230, { parentId: 'subnet' }),
	container('next', 420, 0),
	box('beside', 220, 230, { parentId: 'subnet' }),
]);

function connectable(showing: string | null, hovered: string | null, x: number, y: number) {
	return connectableAt({ page, showing, hovered, point: { x, y }, zoom: 1, reach: 10 });
}

describe('connectableAt', () => {
	it('keeps a shape while the pointer crosses the border of its container to reach a dot', () => {
		expect(connectable('db', 'subnet', 150, 300)).toBe('db');
		expect(connectable('db', null, 150, 306)).toBe('db');
	});

	it('goes to a container once the pointer has left the shape behind', () => {
		expect(connectable('db', 'subnet', 330, 300)).toBe('subnet');
		expect(connectable('db', null, 150, 400)).toBeNull();
	});

	it('goes from a container to a shape or container inside it', () => {
		expect(connectable('subnet', 'db', 150, 285)).toBe('db');
		const nested = pageOf([container('vpc', 0, 0), container('zone', 5, 5, { parentId: 'vpc' })]);
		const at = { point: { x: 6, y: 100 }, zoom: 1, reach: 10 };
		expect(connectableAt({ page: nested, showing: 'vpc', hovered: 'zone', ...at })).toBe('zone');
	});

	it('goes to another shape as soon as the pointer is on it', () => {
		expect(connectable('db', 'beside', 222, 260)).toBe('beside');
	});

	it('still reaches a dot that lies on the label of a shape above', () => {
		const stacked = pageOf([
			box('icon', 0, 0, { shape: 'aws.lambda', width: 64, height: 64, text: 'Lambda' }),
			box('below', -18, 92),
		]);
		const at = { point: { x: 32, y: 76 }, zoom: 1, reach: 10 };
		expect(connectableAt({ page: stacked, showing: 'below', hovered: 'icon', ...at })).toBe(
			'below',
		);
	});
});

describe('openSides', () => {
	it('offers sides that lie over a container next to it', () => {
		const between = pageOf([
			container('left', 0, 0),
			box('middle', 410, 100),
			container('right', 520, 0),
		]);
		expect(openSides(between, between.nodes.middle as never, 1)).toHaveLength(4);
	});

	it('leaves out a side whose dot would lie on another shape', () => {
		const pair = pageOf([box('a', 0, 0), box('b', 110, 0)]);
		expect(openSides(pair, pair.nodes.a as never, 1)).toEqual(['top', 'bottom', 'left']);
	});
});
