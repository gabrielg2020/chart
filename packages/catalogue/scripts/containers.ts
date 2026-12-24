import type { ContainerShape } from '../src/types.ts';

/** `icon` and `iconDark` name a file the build script writes, so they are checked there. */
export type ContainerEntry = Omit<ContainerShape, 'provider' | 'category' | 'kind' | 'frame'>;

function container(
	id: string,
	name: string,
	keywords: string,
	size: [width: number, height: number],
	look: Pick<ContainerShape, 'accent' | 'strokeStyle' | 'tint'> &
		Pick<Partial<ContainerShape>, 'accentDark' | 'icon' | 'iconDark'>,
): ContainerEntry {
	return {
		id,
		name,
		keywords: keywords.split(', '),
		defaultWidth: size[0],
		defaultHeight: size[1],
		...look,
	};
}

export const AwsContainers: ContainerEntry[] = [
	container('aws.cloud', 'AWS Cloud', 'amazon web services, aws, cloud, aws boundary', [880, 600], {
		accent: '#242F3E',
		accentDark: '#B6C2D1',
		strokeStyle: 'solid',
		tint: null,
		icon: 'aws/group-cloud.svg',
		iconDark: 'aws/group-cloud-dark.svg',
	}),
	container('aws.account', 'AWS account', 'account, member account, landing zone', [800, 540], {
		accent: '#E7157B',
		accentDark: '#F0559F',
		strokeStyle: 'solid',
		tint: null,
		icon: 'aws/group-account.svg',
	}),
	container('aws.region', 'Region', 'aws region, eu-west-1, us-east-1, location', [760, 500], {
		accent: '#00A4A6',
		strokeStyle: 'dashed',
		tint: null,
		icon: 'aws/group-region.svg',
	}),
	container(
		'aws.availability-zone',
		'Availability Zone',
		'az, zone, data centre, data center, availability zones',
		[320, 400],
		{ accent: '#147EBA', accentDark: '#4BA3D6', strokeStyle: 'dashed', tint: null },
	),
	container(
		'aws.vpc',
		'VPC',
		'virtual private cloud, amazon vpc, network, private network, vnet, cidr',
		[680, 440],
		{
			accent: '#8C4FFF',
			accentDark: '#A97BFF',
			strokeStyle: 'solid',
			tint: null,
			icon: 'aws/group-vpc.svg',
		},
	),
	container(
		'aws.public-subnet',
		'Public subnet',
		'subnet, public, dmz, internet-facing subnet',
		[280, 180],
		{
			accent: '#7AA116',
			strokeStyle: 'solid',
			tint: '#7AA11618',
			icon: 'aws/group-public-subnet.svg',
		},
	),
	container(
		'aws.private-subnet',
		'Private subnet',
		'subnet, private, internal subnet, isolated subnet',
		[280, 180],
		{
			accent: '#00A4A6',
			strokeStyle: 'solid',
			tint: '#00A4DC18',
			icon: 'aws/group-private-subnet.svg',
		},
	),
	container(
		'aws.security-group',
		'Security group',
		'sg, firewall, firewall rules, inbound rules',
		[240, 180],
		{ accent: '#DD344C', accentDark: '#F0596E', strokeStyle: 'solid', tint: null },
	),
	container(
		'aws.auto-scaling-group',
		'Auto Scaling group',
		'asg, autoscaling, autoscaling group, instance group, scaling group',
		[280, 180],
		{
			accent: '#ED7100',
			strokeStyle: 'dashed',
			tint: null,
			icon: 'aws/group-auto-scaling-group.svg',
		},
	),
	container(
		'aws.ec2-instance-contents',
		'EC2 instance contents',
		'ec2 instance, inside a server, virtual machine, vm',
		[260, 180],
		{
			accent: '#ED7100',
			strokeStyle: 'solid',
			tint: null,
			icon: 'aws/group-ec2-instance-contents.svg',
		},
	),
	container('aws.spot-fleet', 'Spot Fleet', 'spot instances, spot, fleet', [260, 180], {
		accent: '#ED7100',
		strokeStyle: 'solid',
		tint: null,
		icon: 'aws/group-spot-fleet.svg',
	}),
	container(
		'aws.step-functions-workflow',
		'Step Functions workflow',
		'state machine, workflow, sfn',
		[360, 240],
		{
			accent: '#E7157B',
			accentDark: '#F0559F',
			strokeStyle: 'solid',
			tint: null,
			icon: 'aws/step-functions.svg',
		},
	),
	container(
		'aws.iot-greengrass-deployment',
		'IoT Greengrass',
		'greengrass, greengrass deployment, edge device, iot',
		[280, 200],
		{
			accent: '#7AA116',
			strokeStyle: 'solid',
			tint: null,
			icon: 'aws/group-iot-greengrass-deployment.svg',
		},
	),
	container(
		'aws.data-centre',
		'Corporate data centre',
		'corporate data center, data center, data centre, on-premises, on-prem, office, datacenter',
		[360, 260],
		{
			accent: '#7D8998',
			strokeStyle: 'solid',
			tint: null,
			icon: 'aws/group-data-centre.svg',
		},
	),
	container('aws.server-contents', 'Server contents', 'inside a server, host, rack', [260, 180], {
		accent: '#7D8998',
		strokeStyle: 'solid',
		tint: null,
		icon: 'aws/group-server-contents.svg',
	}),
];

export const GcpContainers: ContainerEntry[] = [
	container('gcp.cloud', 'Google Cloud', 'gcp, google cloud platform, cloud', [880, 600], {
		accent: '#4285F4',
		strokeStyle: 'solid',
		tint: null,
		icon: 'gcp/group-cloud.svg',
	}),
	container(
		'gcp.organisation',
		'Organisation',
		'organization, org, company, resource hierarchy',
		[840, 560],
		{
			accent: '#5F6368',
			accentDark: '#A8AEB5',
			strokeStyle: 'solid',
			tint: null,
			icon: 'gcp/group-organisation.svg',
		},
	),
	container('gcp.folder', 'Folder', 'resource folder, resource hierarchy, department', [600, 420], {
		accent: '#5F6368',
		accentDark: '#A8AEB5',
		strokeStyle: 'dashed',
		tint: null,
	}),
	container('gcp.project', 'Project', 'gcp project, google cloud project, account', [760, 500], {
		accent: '#4285F4',
		strokeStyle: 'solid',
		tint: '#4285F410',
		icon: 'gcp/group-project.svg',
	}),
	container('gcp.region', 'Region', 'gcp region, europe-west2, us-central1, location', [680, 440], {
		accent: '#607D8B',
		accentDark: '#90A9B5',
		strokeStyle: 'dashed',
		tint: null,
	}),
	container('gcp.zone', 'Zone', 'gcp zone, availability zone, europe-west2-a', [300, 380], {
		accent: '#E8710A',
		strokeStyle: 'dashed',
		tint: null,
	}),
	container(
		'gcp.vpc',
		'VPC network',
		'vpc, virtual private cloud, network, private network, shared vpc',
		[640, 420],
		{
			accent: '#1A73E8',
			accentDark: '#669DF6',
			strokeStyle: 'solid',
			tint: null,
			icon: 'gcp/virtual-private-cloud.svg',
		},
	),
	container('gcp.subnet', 'Subnet', 'subnetwork, private subnet, ip range, cidr', [280, 200], {
		accent: '#34A853',
		strokeStyle: 'solid',
		tint: '#34A85318',
	}),
	container(
		'gcp.firewall-rules',
		'Firewall rules',
		'firewall, firewall rule group, security group, network tags',
		[240, 180],
		{
			accent: '#D93025',
			accentDark: '#F28B82',
			strokeStyle: 'solid',
			tint: null,
			icon: 'gcp/cloud-firewall.svg',
		},
	),
	container(
		'gcp.instance-group',
		'Instance group',
		'managed instance group, mig, autoscaling, auto scaling group, vm group',
		[280, 180],
		{
			accent: '#9A6A00',
			accentDark: '#FBBC04',
			strokeStyle: 'dashed',
			tint: null,
			icon: 'gcp/compute-engine.svg',
		},
	),
	container(
		'gcp.gke-cluster',
		'GKE cluster',
		'kubernetes cluster, google kubernetes engine cluster, k8s cluster, cluster, node pool',
		[400, 280],
		{
			accent: '#4285F4',
			strokeStyle: 'solid',
			tint: '#4285F410',
			icon: 'gcp/gke.svg',
		},
	),
	container(
		'gcp.on-premises',
		'On-premises',
		'on-prem, on premises, data centre, data center, corporate network, office',
		[360, 260],
		{
			accent: '#7D6E63',
			accentDark: '#BCAAA4',
			strokeStyle: 'solid',
			tint: null,
			icon: 'gcp/group-organisation.svg',
		},
	),
];
