import { findShape, type ShapeDefinition, Shapes } from '@chart/catalogue';
import { simplifyName } from './cloudShapes.ts';

/** Full names, short names and nicknames that can only mean one service. Values are shape ids. */
const nicknames: Record<string, string> = {
	'Simple Storage Service': 'aws.s3',
	'S3 bucket': 'aws.s3',
	'Lambda function': 'aws.lambda',
	'Elastic Compute Cloud': 'aws.ec2',
	'EC2 instance': 'aws.ec2',
	'EC2 instances': 'aws.ec2',
	'Elastic Container Service': 'aws.ecs',
	'ECS cluster': 'aws.ecs',
	'ECS Fargate': 'aws.fargate',
	'Elastic Kubernetes Service': 'aws.eks',
	'EKS cluster': 'aws.eks',
	'Elastic Container Registry': 'aws.ecr',
	'Elastic Block Store': 'aws.ebs',
	'Elastic File System': 'aws.efs',
	'Relational Database Service': 'aws.rds',
	'RDS Postgres': 'aws.rds',
	'RDS PostgreSQL': 'aws.rds',
	'RDS MySQL': 'aws.rds',
	'DynamoDB table': 'aws.dynamodb',
	'Dynamo DB': 'aws.dynamodb',
	'Aurora Postgres': 'aws.aurora',
	'Aurora PostgreSQL': 'aws.aurora',
	'Aurora MySQL': 'aws.aurora',
	'ElastiCache Redis': 'aws.elasticache',
	'ElastiCache for Redis': 'aws.elasticache',
	'CloudFront distribution': 'aws.cloudfront',
	'CloudFront CDN': 'aws.cloudfront',
	'CloudFront function': 'aws.res.cloudfront-functions',
	Route53: 'aws.route-53',
	'Route 53 hosted zone': 'aws.route-53',
	'Simple Queue Service': 'aws.sqs',
	'SQS queue': 'aws.sqs',
	'Simple Notification Service': 'aws.sns',
	'SNS topic': 'aws.sns',
	'Simple Email Service': 'aws.ses',
	'Event Bridge': 'aws.eventbridge',
	'EventBridge rule': 'aws.eventbridge',
	'EventBridge bus': 'aws.eventbridge',
	'Step Function': 'aws.step-functions',
	'AWS WAF': 'aws.waf',
	'AWS Certificate Manager': 'aws.acm',
	ACM: 'aws.acm',
	'AWS KMS': 'aws.kms',
	'AWS Key Management Service': 'aws.kms',
	'AWS IAM': 'aws.iam',
	'IAM role': 'aws.res.iam-role',
	'Identity and Access Management': 'aws.iam',
	'Elastic Load Balancer': 'aws.elb',
	'Application Load Balancer': 'aws.res.alb',
	ALB: 'aws.res.alb',
	'Network Load Balancer': 'aws.res.nlb',
	NLB: 'aws.res.nlb',
	'NAT Gateway': 'aws.res.nat-gateway',
	'Internet Gateway': 'aws.res.internet-gateway',
	'CloudWatch alarm': 'aws.cloudwatch',
	'CloudWatch alarms': 'aws.cloudwatch',
	'CloudWatch logs': 'aws.res.cloudwatch-logs',
	'SSM Parameter Store': 'aws.res.parameter-store',
	'Parameter Store': 'aws.res.parameter-store',
	'Cognito user pool': 'aws.cognito',
	'Amazon API Gateway': 'aws.api-gateway',
	'AWS API Gateway': 'aws.api-gateway',
	'Kinesis Data Firehose': 'aws.firehose',
	'Kinesis Firehose': 'aws.firehose',
	'Amazon MSK': 'aws.msk',
	'Managed Streaming for Apache Kafka': 'aws.msk',
	'Google Cloud Storage': 'gcp.cloud-storage',
	'Cloud Storage bucket': 'gcp.cloud-storage',
	'GCS bucket': 'gcp.cloud-storage',
	GCS: 'gcp.cloud-storage',
	'Google Compute Engine': 'gcp.compute-engine',
	GCE: 'gcp.compute-engine',
	'Google Kubernetes Engine': 'gcp.gke',
	'GKE cluster': 'gcp.gke',
	'Cloud Run service': 'gcp.cloud-run',
	'Cloud Run job': 'gcp.cloud-run',
	'Cloud Function': 'gcp.cloud-functions',
	'Cloud Run functions': 'gcp.cloud-functions',
	'Pub Sub': 'gcp.pubsub',
	'Pub/Sub topic': 'gcp.pubsub',
	'Cloud Pub/Sub': 'gcp.pubsub',
	'Cloud SQL Postgres': 'gcp.cloud-sql',
	'Cloud SQL PostgreSQL': 'gcp.cloud-sql',
	'Cloud SQL for PostgreSQL': 'gcp.cloud-sql',
	'Cloud Spanner': 'gcp.spanner',
	'Cloud Bigtable': 'gcp.bigtable',
	'Cloud Firestore': 'gcp.firestore',
	'Cloud Memorystore': 'gcp.memorystore',
	'Memorystore Redis': 'gcp.memorystore',
	'Big Query': 'gcp.bigquery',
	'Cloud Load Balancer': 'gcp.cloud-load-balancing',
	'Google Cloud Load Balancing': 'gcp.cloud-load-balancing',
	'Cloud Dataflow': 'gcp.dataflow',
	'Cloud Dataproc': 'gcp.dataproc',
};

/**
 * Names of services that are also everyday words, so on their own they prove nothing. With the
 * maker's name in front, as in `AWS Backup`, they still count.
 */
const everydayWords = new Set(
	[
		'activate',
		'api',
		'artifact',
		'backup',
		'batch',
		'billing',
		'braket',
		'chatbot',
		'cli',
		'config',
		'connect',
		'connectors',
		'container',
		'forecast',
		'fsx',
		'glue',
		'inspector',
		'interconnect',
		'iq',
		'lex',
		'marketplace',
		'mq',
		'nova',
		'observability',
		'organizations',
		'outposts',
		'panorama',
		'personalize',
		'proton',
		'q',
		'quick',
		'quotas',
		'repost',
		'sdks',
		'service catalog',
		'shield',
		'signer',
		'support',
		'sustainability',
		'tools and sdks',
		'transform',
		'translate',
		'wavelength',
		'workflows',
	].map(simplifyName),
);

const makers = /^\s*(amazon|aws|google cloud|google|gcp)\s+(?=\S)/i;

/** The name as it is written: maker removed, lower case, single spaces. */
function plainName(name: string): string {
	return simplifyName(name.replace(makers, ''));
}

/** A whole service, not a part of one or the icon of a category. */
function isService(shape: ShapeDefinition): boolean {
	return (
		shape.kind === 'icon' &&
		(shape.provider === 'aws' || shape.provider === 'gcp') &&
		!/^\w+\.(?:res|category)\./.test(shape.id)
	);
}

type NameTable = ReadonlyMap<string, ShapeDefinition | null>;
type Maker = 'aws' | 'gcp';

let servicesByMaker: Record<Maker, Map<string, ShapeDefinition>> | null = null;

/** The services of one cloud under their own names, for a name whose maker is known. */
function servicesOf(maker: Maker): ReadonlyMap<string, ShapeDefinition> {
	if (!servicesByMaker) {
		servicesByMaker = { aws: new Map(), gcp: new Map() };
		for (const shape of Shapes.filter(isService)) {
			const services = servicesByMaker[shape.provider as Maker];
			for (const name of [shape.name, shape.id.split('.').at(-1) ?? '']) {
				const key = plainName(name);
				if (!services.has(key)) services.set(key, shape);
			}
		}
	}
	return servicesByMaker[maker];
}

let servicesByName: NameTable | null = null;

/** Null marks a name that two clouds share, such as `API Gateway`. */
function serviceTable(): NameTable {
	if (servicesByName) return servicesByName;
	const table = new Map<string, ShapeDefinition | null>();
	const add = (name: string, shape: ShapeDefinition): void => {
		const key = plainName(name);
		const before = table.get(key);
		table.set(key, before === undefined || before === shape ? shape : null);
	};
	for (const shape of Shapes.filter(isService)) {
		add(shape.name, shape);
		add(shape.id.slice(shape.id.indexOf('.') + 1), shape);
	}
	for (const [name, id] of Object.entries(nicknames)) {
		const shape = findShape(id);
		if (shape && !table.has(plainName(name))) add(name, shape);
	}
	// A part counts when its name begins with its service, as `SQS message` does and `Queue` does not.
	const services = [...table.keys()].filter((key) => key.length > 1);
	for (const shape of Shapes.filter((part) => part.id.startsWith('aws.res.'))) {
		const key = plainName(shape.name);
		const isClear = services.some((service) => key.startsWith(service) && key !== service);
		if (isClear && !table.has(key)) table.set(key, shape);
	}
	servicesByName = table;
	return table;
}

function makerOf(name: string): Maker | null {
	const maker = makers.exec(name)?.[1]?.toLowerCase();
	if (!maker) return null;
	return maker === 'amazon' || maker === 'aws' ? 'aws' : 'gcp';
}

/**
 * The service that a name stands for, but only when it cannot mean anything else. `hint` settles
 * names that both clouds use.
 */
export function findServiceByName(
	name: string,
	hint: Maker | null = null,
): ShapeDefinition | undefined {
	const key = plainName(name);
	if (key.length === 0 || key.length > 60) return undefined;
	const named = makerOf(name);
	if (!named && everydayWords.has(key)) return undefined;
	const maker = named ?? hint;
	const found = serviceTable().get(key);
	if (found && (!maker || found.provider === maker)) return found;
	return maker ? servicesOf(maker).get(key) : undefined;
}
