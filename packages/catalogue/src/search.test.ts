import { describe, expect, it } from 'vitest';
import { searchShapes } from './index.ts';

function firstIds(query: string, count = 1): string[] {
	return searchShapes(query, { limit: count }).map((shape) => shape.id);
}

describe('searchShapes', () => {
	it.each([
		['lambda', 'aws.lambda'],
		['s3', 'aws.s3'],
		['k8s', 'brand.kubernetes'],
		['kubernetes', 'brand.kubernetes'],
		['postgres', 'brand.postgres'],
		['cdn', 'aws.cloudfront'],
		['composer', 'gcp.cloud-composer'],
		['gcs bucket', 'gcp.cloud-storage'],
		['key value store cloudfront', 'aws.cloudfront'],
		['dns', 'aws.route-53'],
		['load balancer', 'aws.elb'],
		['bucket', 'aws.s3'],
		['bigquery', 'gcp.bigquery'],
		['pub/sub', 'gcp.pubsub'],
		['pubsub', 'gcp.pubsub'],
		['cloud run', 'gcp.cloud-run'],
		['secrets', 'aws.secrets-manager'],
		['waf', 'aws.waf'],
		['email', 'aws.ses'],
		['cron', 'gcp.cloud-scheduler'],
		['vpc', 'aws.vpc'],
		['region', 'aws.region'],
		['public subnet', 'aws.public-subnet'],
		['dynamo', 'aws.dynamodb'],
		['cloudflare', 'brand.cloudflare'],
		['github', 'brand.github'],
		['user', 'general.person'],
		['database', 'general.database'],
		['step functions', 'aws.step-functions'],
		['eventbridge', 'aws.eventbridge'],
		['vertex', 'gcp.vertex-ai'],
		['gke', 'gcp.gke'],
		['ecs', 'aws.ecs'],
		['fargate', 'aws.fargate'],
		['cloudwatch', 'aws.cloudwatch'],
		['iam', 'aws.iam'],
		['alb', 'aws.res.alb'],
	])('puts the obvious shape first for %s', (query, id) => {
		expect(firstIds(query)).toEqual([id]);
	});

	it.each([
		['aws lambda', 'aws.lambda'],
		['amazon simple queue service', 'aws.sqs'],
		['Google Kubernetes Engine', 'gcp.gke'],
		['google cloud run', 'gcp.cloud-run'],
		['aws.alb', 'aws.res.alb'],
		['nat gateway', 'aws.res.nat-gateway'],
		['s3 bucket', 'aws.res.s3-bucket'],
		['server', 'aws.res.server'],
		['event bus', 'aws.eventbridge'],
	])('understands the longer or stricter name %s', (query, id) => {
		expect(firstIds(query)).toEqual([id]);
	});

	it('shows the queues of both clouds and the plain one together', () => {
		expect(firstIds('queue', 12)).toEqual(
			expect.arrayContaining(['general.queue', 'aws.sqs', 'gcp.pubsub']),
		);
	});

	it.each([
		['dns', 'gcp.cloud-dns'],
		['cdn', 'gcp.cloud-cdn'],
		['bucket', 'gcp.cloud-storage'],
		['secrets', 'gcp.secret-manager'],
		['vpc', 'gcp.vpc'],
		['waf', 'gcp.cloud-armor'],
		['cron', 'aws.eventbridge'],
		['user', 'aws.res.user'],
		['llm', 'aws.bedrock'],
		['vector search', 'aws.opensearch'],
	])('has %s in the first results as %s too', (query, id) => {
		expect(firstIds(query, 8)).toContain(id);
	});

	it('forgives one slip in a long word', () => {
		expect(firstIds('kubernets')).toEqual(['brand.kubernetes']);
		expect(firstIds('dynmodb')).toEqual(['aws.dynamodb']);
	});

	it('settles for most of the words when nothing has them all', () => {
		expect(firstIds('managed kafka cluster', 2)).toContain('aws.msk');
	});

	it('finds nothing for a word no shape has', () => {
		expect(searchShapes('zzzz')).toEqual([]);
		expect(searchShapes('constructor')).toEqual([]);
	});

	it('keeps to the provider and kind asked for', () => {
		const found = searchShapes('vpc', { provider: 'gcp', kind: 'container' });
		expect(found.map((shape) => shape.id)).toEqual(['gcp.vpc']);
	});

	it('lists everything in catalogue order when the box is empty', () => {
		expect(firstIds(' ')).toEqual(['general.rectangle']);
	});
});
