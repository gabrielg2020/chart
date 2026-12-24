import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findShape, Shapes } from './index.ts';

const iconsFolder = join(import.meta.dirname, '../icons');
const iconFiles = readdirSync(iconsFolder, { recursive: true, encoding: 'utf8' }).filter((path) =>
	path.endsWith('.svg'),
);

function iconsOf(shape: (typeof Shapes)[number]): string[] {
	if (shape.kind === 'shape') return [];
	return [shape.icon, shape.iconDark].filter((icon) => icon !== undefined);
}

describe('the catalogue', () => {
	it('gives every shape its own well-formed id', () => {
		const ids = Shapes.map((shape) => shape.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids.filter((id) => !/^(general|aws|gcp|brand)(\.[a-z0-9-]+){1,2}$/.test(id))).toEqual(
			[],
		);
		expect(Shapes.filter((shape) => !shape.id.startsWith(`${shape.provider}.`))).toEqual([]);
	});

	it.each([
		'aws.lambda',
		'aws.s3',
		'aws.ec2',
		'aws.rds',
		'aws.dynamodb',
		'aws.api-gateway',
		'aws.sqs',
		'aws.res.s3-bucket',
		'aws.res.lambda-function',
		'gcp.cloud-run',
		'gcp.bigquery',
		'gcp.pubsub',
		'gcp.gke',
		'brand.cloudflare',
	])('has %s', (id) => {
		expect(findShape(id)?.kind).toBe('icon');
	});

	it('has the frames both clouds draw with', () => {
		const frames = ['aws.vpc', 'aws.public-subnet', 'aws.security-group', 'gcp.project', 'gcp.vpc'];
		expect(frames.map((id) => findShape(id)?.kind)).toEqual(frames.map(() => 'container'));
	});

	it('has a file for every icon, and no file without a shape', () => {
		const used = new Set(Shapes.flatMap(iconsOf));
		expect([...used].filter((icon) => !existsSync(join(iconsFolder, icon)))).toEqual([]);
		expect(iconFiles.filter((icon) => !used.has(icon))).toEqual([]);
	});

	it('finds every AWS service by its official name', () => {
		expect(findShape('aws.sqs')?.keywords).toContain('amazon simple queue service');
		expect(findShape('aws.kms')?.keywords).toContain('aws key management service');
	});

	it('keeps keywords in lower case and without repeats', () => {
		const untidy = Shapes.filter(
			({ keywords }) =>
				new Set(keywords).size !== keywords.length ||
				keywords.some((keyword) => keyword !== keyword.toLowerCase().trim() || keyword === ''),
		);
		expect(untidy.map((shape) => shape.id)).toEqual([]);
	});
});

describe('the icon files', () => {
	const sources = iconFiles.map((path) => ({
		path,
		source: readFileSync(join(iconsFolder, path), 'utf8'),
	}));
	const failing = (isBad: (source: string) => boolean) =>
		sources.filter(({ source }) => isBad(source)).map(({ path }) => path);

	it('cannot run or load anything', () => {
		expect(
			failing((source) => /<script|<foreignObject|<style|<image|javascript:/i.test(source)),
		).toEqual([]);
		expect(failing((source) => /\son[a-z]+\s*=/i.test(source))).toEqual([]);
		expect(
			failing((source) => /(?:https?:)?\/\//.test(source.replace(/xmlns(:\w+)?="[^"]*"/g, ''))),
		).toEqual([]);
	});

	it('keep their viewBox', () => {
		expect(failing((source) => !/^<svg[^>]*viewBox="0 0 [\d.]+ [\d.]+"/.test(source))).toEqual([]);
	});

	it('never share an id, so several can be on one page', () => {
		const ids = sources.flatMap(({ source }) =>
			[...source.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]),
		);
		expect(ids.length).toBeGreaterThan(0);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
