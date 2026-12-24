/**
 * What people call each service. Keyed by category, then by the file name in the pack.
 *
 * The order is the order in the shape panel and breaks ties in search, so common services come
 * first. Keywords run from the service's own names, through what it does in plain words, to the
 * equivalent on the other cloud. Shape ids are stored in charts: never rename one.
 */
export type ServiceEntry = [id: string, name: string, keywords?: string];
export type ServiceTable = Record<string, Record<string, ServiceEntry>>;

export const AwsServices: ServiceTable = {
	Compute: {
		'AWS-Lambda': [
			'lambda',
			'Lambda',
			'serverless function, function, faas, functions as a service, serverless, serverless compute, cloud functions, cloud run functions',
		],
		'Amazon-EC2': [
			'ec2',
			'EC2',
			'elastic compute cloud, virtual machine, vm, instance, server, compute, virtual server, compute engine, gce',
		],
		'Amazon-EC2-Auto-Scaling': [
			'ec2-auto-scaling',
			'EC2 Auto Scaling',
			'autoscaling, asg, auto scaling group, scale out, managed instance group',
		],
		'AWS-Batch': ['batch', 'Batch', 'batch jobs, batch processing, job queue, hpc, cloud batch'],
		'AWS-Elastic-Beanstalk': [
			'elastic-beanstalk',
			'Elastic Beanstalk',
			'beanstalk, eb, paas, platform as a service, web app hosting, app engine',
		],
		'AWS-App-Runner': [
			'app-runner',
			'App Runner',
			'managed containers, run container, web service, paas, cloud run',
		],
		'Amazon-Lightsail': [
			'lightsail',
			'Lightsail',
			'vps, virtual private server, simple server, web hosting',
		],
		'Amazon-EC2-Image-Builder': [
			'ec2-image-builder',
			'EC2 Image Builder',
			'ami builder, golden image, machine image, packer',
		],
		'AWS-Outposts-family': [
			'outposts',
			'Outposts',
			'on-premises, on-prem aws, hybrid cloud, distributed cloud',
		],
		'AWS-Outposts-rack': ['outposts-rack', 'Outposts rack', 'on-premises rack, hybrid cloud'],
		'AWS-Outposts-servers': [
			'outposts-servers',
			'Outposts servers',
			'on-premises server, hybrid cloud',
		],
		'AWS-Local-Zones': ['local-zones', 'Local Zones', 'edge, low latency, metro zone'],
		'AWS-Wavelength': ['wavelength', 'Wavelength', '5g, edge, telecom, mobile edge'],
		'AWS-Serverless-Application-Repository': [
			'serverless-application-repository',
			'Serverless Application Repository',
			'sar, serverless apps, sam templates',
		],
		'AWS-Nitro-Enclaves': [
			'nitro-enclaves',
			'Nitro Enclaves',
			'confidential computing, isolated compute, enclave',
		],
		'AWS-Compute-Optimizer': [
			'compute-optimizer',
			'Compute Optimizer',
			'right sizing, rightsizing, recommender, cost optimisation',
		],
		'AWS-Parallel-Cluster': [
			'parallelcluster',
			'ParallelCluster',
			'hpc, high performance computing',
		],
		'AWS-Parallel-Computing-Service': [
			'parallel-computing-service',
			'Parallel Computing Service',
			'pcs, hpc, slurm, high performance computing',
		],
		'Amazon-Elastic-VMware-Service': [
			'elastic-vmware-service',
			'Elastic VMware Service',
			'evs, vmware, vsphere, vmware cloud, vmware engine',
		],
		Bottlerocket: ['bottlerocket', 'Bottlerocket', 'container os, linux, container-optimized os'],
		'Elastic-Fabric-Adapter': [
			'elastic-fabric-adapter',
			'Elastic Fabric Adapter',
			'efa, hpc network, network interface',
		],
		'Amazon-DCV': ['dcv', 'DCV', 'nice dcv, remote desktop, remote display'],
		'Amazon-Lightsail-for-Research': [
			'lightsail-for-research',
			'Lightsail for Research',
			'research computing, vps',
		],
		'AWS-SimSpace-Weaver': ['simspace-weaver', 'SimSpace Weaver', 'simulation, spatial simulation'],
	},
	Containers: {
		'Amazon-Elastic-Container-Service': [
			'ecs',
			'ECS',
			'elastic container service, containers, docker, container orchestration, run containers, cloud run, gke',
		],
		'AWS-Fargate': [
			'fargate',
			'Fargate',
			'serverless containers, containers, docker, ecs fargate, cloud run, gke autopilot',
		],
		'Amazon-Elastic-Kubernetes-Service': [
			'eks',
			'EKS',
			'elastic kubernetes service, kubernetes, k8s, managed kubernetes, containers, container orchestration, gke',
		],
		'Amazon-Elastic-Container-Registry': [
			'ecr',
			'ECR',
			'elastic container registry, container registry, docker registry, docker images, image registry, artifact registry, gcr',
		],
		'Red-Hat-OpenShift-Service-on-AWS': [
			'rosa',
			'Red Hat OpenShift Service',
			'rosa, openshift, red hat, kubernetes',
		],
		'Amazon-EKS-Anywhere': ['eks-anywhere', 'EKS Anywhere', 'eks-a, on-premises kubernetes, k8s'],
		'Amazon-EKS-Distro': ['eks-distro', 'EKS Distro', 'eks-d, kubernetes distribution, k8s'],
		'Amazon-ECS-Anywhere': ['ecs-anywhere', 'ECS Anywhere', 'on-premises containers, hybrid'],
	},
	Storage: {
		'Amazon-Simple-Storage-Service': [
			's3',
			'S3',
			'simple storage service, object storage, bucket, blob storage, files, storage, static website, file uploads, data lake, cloud storage, gcs',
		],
		'Amazon-Elastic-Block-Store': [
			'ebs',
			'EBS',
			'elastic block store, block storage, disk, volume, ssd, hard drive, persistent disk, hyperdisk',
		],
		'Amazon-EFS': [
			'efs',
			'EFS',
			'elastic file system, file storage, nfs, shared file system, network drive, filestore',
		],
		'AWS-Backup': ['backup', 'Backup', 'backups, restore, snapshots, backup and dr'],
		'Amazon-Simple-Storage-Service-Glacier': [
			's3-glacier',
			'S3 Glacier',
			'glacier, archive, cold storage, archival storage, long-term storage, archive storage',
		],
		'Amazon-FSx': ['fsx', 'FSx', 'file system, file storage, managed file server, netapp volumes'],
		'Amazon-FSx-for-Lustre': [
			'fsx-for-lustre',
			'FSx for Lustre',
			'lustre, hpc storage, parallel file system, managed lustre',
		],
		'Amazon-FSx-for-WFS': [
			'fsx-for-windows',
			'FSx for Windows File Server',
			'windows file share, smb, windows storage, file server',
		],
		'Amazon-FSx-for-NetApp-ONTAP': [
			'fsx-for-netapp-ontap',
			'FSx for NetApp ONTAP',
			'netapp, ontap, nas, netapp volumes',
		],
		'Amazon-FSx-for-OpenZFS': ['fsx-for-openzfs', 'FSx for OpenZFS', 'zfs, openzfs, nas'],
		'AWS-Storage-Gateway': [
			'storage-gateway',
			'Storage Gateway',
			'hybrid storage, on-premises storage, file gateway, tape gateway',
		],
		'AWS-Elastic-Disaster-Recovery': [
			'elastic-disaster-recovery',
			'Elastic Disaster Recovery',
			'drs, disaster recovery, dr, failover, cloudendure, backup and dr',
		],
		'Amazon-File-Cache': ['file-cache', 'File Cache', 'nfs cache, high speed cache'],
		'AWS-Snowball': [
			'snowball',
			'Snowball',
			'snow family, offline data transfer, data migration, transfer appliance',
		],
		'AWS-Snowball-Edge': [
			'snowball-edge',
			'Snowball Edge',
			'snow family, edge computing, offline data transfer, transfer appliance',
		],
		'Amazon-S3-on-Outposts': [
			's3-on-outposts',
			'S3 on Outposts',
			'on-premises object storage, local bucket',
		],
	},
	Databases: {
		'Amazon-RDS': [
			'rds',
			'RDS',
			'relational database service, database, sql database, relational database, postgres, postgresql, mysql, mariadb, sql server, oracle, managed database, cloud sql',
		],
		'Amazon-DynamoDB': [
			'dynamodb',
			'DynamoDB',
			'dynamo, nosql, ddb, nosql database, database, key-value store, kv, document database, firestore, bigtable, datastore',
		],
		'Amazon-Aurora': [
			'aurora',
			'Aurora',
			'aurora serverless, aurora dsql, dsql, database, relational database, sql database, postgres, postgresql, mysql, alloydb, spanner',
		],
		'Amazon-ElastiCache': [
			'elasticache',
			'ElastiCache',
			'cache, redis, valkey, memcached, in-memory cache, in-memory database, session store, memorystore',
		],
		'Amazon-DocumentDB': [
			'documentdb',
			'DocumentDB',
			'mongodb, mongo, document database, nosql, json database, firestore',
		],
		'Amazon-Neptune': [
			'neptune',
			'Neptune',
			'graph database, graph, gremlin, sparql, spanner graph',
		],
		'Amazon-MemoryDB': [
			'memorydb',
			'MemoryDB',
			'redis, valkey, in-memory database, durable redis, memorystore',
		],
		'Amazon-Keyspaces': ['keyspaces', 'Keyspaces', 'cassandra, wide column, nosql, cql, bigtable'],
		'Amazon-Timestream': [
			'timestream',
			'Timestream',
			'time series database, time series, timeseries, influxdb, metrics store',
		],
		'AWS-Database-Migration-Service': [
			'dms',
			'Database Migration Service',
			'dms, database migration, replication, change data capture, cdc, datastream',
		],
		'Oracle-Database-at-AWS': [
			'oracle-database',
			'Oracle Database@AWS',
			'oracle, exadata, oracle database at aws',
		],
	},
	'Networking and content delivery': {
		'Amazon-CloudFront': [
			'cloudfront',
			'CloudFront',
			'cdn, content delivery network, edge cache, edge, static hosting, distribution, cloud cdn, media cdn, keyvaluestore, key value store',
		],
		'Amazon-Route-53': [
			'route-53',
			'Route 53',
			'dns, r53, domain name system, domains, domain registrar, nameserver, cloud dns',
		],
		'Amazon-API-Gateway': [
			'api-gateway',
			'API Gateway',
			'apigw, api gw, rest api, http api, server api, websocket api, api management, api, apigee, cloud endpoints',
		],
		'Elastic-Load-Balancing': [
			'elb',
			'Elastic Load Balancing',
			'load balancer, load balancing, lb, elastic load balancer, reverse proxy, cloud load balancing',
		],
		'Amazon-Virtual-Private-Cloud': [
			'virtual-private-cloud',
			'Virtual Private Cloud',
			'vpc, vpc service, private network, network, virtual network, vnet, vpc network',
		],
		'AWS-PrivateLink': [
			'privatelink',
			'PrivateLink',
			'private link, private endpoint, vpc endpoint service, private service connect',
		],
		'AWS-Transit-Gateway': [
			'transit-gateway',
			'Transit Gateway',
			'tgw, network hub, vpc routing, hub and spoke, network connectivity center',
		],
		'AWS-Direct-Connect': [
			'direct-connect',
			'Direct Connect',
			'dx, dedicated connection, leased line, private connection, cloud interconnect',
		],
		'AWS-Site-to-Site-VPN': [
			'site-to-site-vpn',
			'Site-to-Site VPN',
			'vpn, ipsec, tunnel, cloud vpn',
		],
		'AWS-Client-VPN': ['client-vpn', 'Client VPN', 'vpn, remote access, openvpn, tunnel'],
		'AWS-Global-Accelerator': [
			'global-accelerator',
			'Global Accelerator',
			'anycast, static ip, global traffic, premium network tier',
		],
		'AWS-Cloud-Map': [
			'cloud-map',
			'Cloud Map',
			'service discovery, service registry, service directory',
		],
		'Amazon-VPC-Lattice': [
			'vpc-lattice',
			'VPC Lattice',
			'service networking, service mesh, service to service, service mesh',
		],
		'AWS-App-Mesh': [
			'app-mesh',
			'App Mesh',
			'service mesh, envoy, istio, sidecar, cloud service mesh, traffic director',
		],
		'AWS-Cloud-WAN': [
			'cloud-wan',
			'Cloud WAN',
			'wide area network, wan, global network, network connectivity center',
		],
		'AWS-Verified-Access': [
			'verified-access',
			'Verified Access',
			'zero trust, ztna, identity-aware proxy, iap',
		],
		'Amazon-Application-Recovery-Controller': [
			'application-recovery-controller',
			'Application Recovery Controller',
			'arc, failover, zonal shift, multi-region, disaster recovery',
		],
		'AWS-Interconnect': [
			'interconnect',
			'Interconnect',
			'multicloud, private connection, cross-cloud interconnect',
		],
		'AWS-RTB-Fabric': ['rtb-fabric', 'RTB Fabric', 'real-time bidding, ad tech, advertising'],
	},
	'Application integration': {
		'Amazon-Simple-Queue-Service': [
			'sqs',
			'SQS',
			'simple queue service, queue, message queue, messaging, job queue, dead letter queue, dlq, fifo queue, pub/sub, cloud tasks',
		],
		'Amazon-Simple-Notification-Service': [
			'sns',
			'SNS',
			'simple notification service, notifications, pub/sub, pubsub, topic, push notifications, fan out, sms, text messages',
		],
		'Amazon-EventBridge': [
			'eventbridge',
			'EventBridge',
			'event bus, message bus, events, cloudwatch events, event router, event-driven, cron, scheduler, schedule, scheduled job, webhooks, eventarc, cloud scheduler',
		],
		'AWS-Step-Functions': [
			'step-functions',
			'Step Functions',
			'sfn, state machine, workflow, workflow engine, orchestration, saga, workflows',
		],
		'AWS-AppSync': [
			'appsync',
			'AppSync',
			'graphql, graphql api, realtime api, websocket, subscriptions',
		],
		'Amazon-MQ': [
			'mq',
			'Amazon MQ',
			'rabbitmq, activemq, message broker, message queue, broker, amqp',
		],
		'Amazon-Managed-Workflows-for-Apache-Airflow': [
			'mwaa',
			'Managed Airflow',
			'mwaa, airflow, apache airflow, dag, data pipeline, workflow, cloud composer',
		],
		'Amazon-AppFlow': [
			'appflow',
			'AppFlow',
			'saas integration, data sync, etl, application integration',
		],
		'AWS-B2B-Data-Interchange': ['b2b-data-interchange', 'B2B Data Interchange', 'edi, x12, b2b'],
		'AWS-Express-Workflows': [
			'step-functions-express',
			'Step Functions Express',
			'express workflows, state machine, workflow',
		],
	},
	'Security and identity': {
		'AWS-Identity-and-Access-Management': [
			'iam',
			'IAM',
			'identity and access management, permissions, roles, policies, access control, users, authorisation, authorization, cloud iam',
		],
		'Amazon-Cognito': [
			'cognito',
			'Cognito',
			'login, auth, sign in, sign up, authentication, user pool, identity pool, oauth, oidc, users, identity platform, firebase auth',
		],
		'AWS-Secrets-Manager': [
			'secrets-manager',
			'Secrets Manager',
			'secrets, secret, passwords, credentials, api keys, vault, secret manager',
		],
		'AWS-Key-Management-Service': [
			'kms',
			'KMS',
			'key management service, encryption, encryption keys, keys, cmk, customer managed key, cloud kms',
		],
		'AWS-WAF': [
			'waf',
			'WAF',
			'web application firewall, firewall, bot protection, rate limiting, cloud armor',
		],
		'AWS-Certificate-Manager': [
			'acm',
			'Certificate Manager',
			'acm, certificate, certificates, ssl, tls, https, ssl certificate, certificate manager',
		],
		'AWS-Shield': ['shield', 'Shield', 'ddos, ddos protection, cloud armor'],
		'Amazon-GuardDuty': [
			'guardduty',
			'GuardDuty',
			'threat detection, intrusion detection, malware protection, security monitoring, security command center',
		],
		'AWS-IAM-Identity-Center': [
			'iam-identity-center',
			'IAM Identity Center',
			'sso, single sign-on, aws sso, workforce login, cloud identity',
		],
		'AWS-Security-Hub': [
			'security-hub',
			'Security Hub',
			'security findings, compliance, cspm, security posture, security command center',
		],
		'Amazon-Inspector': [
			'inspector',
			'Inspector',
			'vulnerability scanning, vulnerabilities, cve, security scanner, web security scanner',
		],
		'Amazon-Macie': [
			'macie',
			'Macie',
			'sensitive data, pii, data loss prevention, dlp, sensitive data protection',
		],
		'AWS-Network-Firewall': [
			'network-firewall',
			'Network Firewall',
			'firewall, intrusion prevention, ips, cloud ngfw',
		],
		'AWS-Firewall-Manager': [
			'firewall-manager',
			'Firewall Manager',
			'firewall, firewall policies, central firewall',
		],
		'AWS-Directory-Service': [
			'directory-service',
			'Directory Service',
			'active directory, managed microsoft ad, ldap, managed ad',
		],
		'AWS-CloudHSM': [
			'cloudhsm',
			'CloudHSM',
			'hsm, hardware security module, encryption keys, cloud hsm',
		],
		'AWS-Private-Certificate-Authority': [
			'private-ca',
			'Private Certificate Authority',
			'private ca, pca, acm pca, certificate authority, pki, certificate authority service',
		],
		'Amazon-Detective': ['detective', 'Detective', 'security investigation, root cause, forensics'],
		'Amazon-Verified-Permissions': [
			'verified-permissions',
			'Verified Permissions',
			'authorisation, authorization, cedar, policy engine, fine-grained access',
		],
		'Amazon-Security-Lake': [
			'security-lake',
			'Security Lake',
			'security data lake, siem, ocsf, security logs, google secops',
		],
		'AWS-Resource-Access-Manager': [
			'ram',
			'Resource Access Manager',
			'ram, share resources, cross-account sharing',
		],
		'AWS-Audit-Manager': ['audit-manager', 'Audit Manager', 'audit, compliance, evidence, soc 2'],
		'AWS-Artifact': ['artifact', 'Artifact', 'compliance reports, soc report, iso certificates'],
		'AWS-Signer': ['signer', 'Signer', 'code signing, binary authorization'],
		'AWS-Payment-Cryptography': [
			'payment-cryptography',
			'Payment Cryptography',
			'payments, pci, card payments, hsm',
		],
		'Amazon-Cloud-Directory': [
			'cloud-directory',
			'Cloud Directory',
			'directory, hierarchical data',
		],
		'AWS-Security-Agent': [
			'security-agent',
			'Security Agent',
			'ai agent, penetration testing, pentest',
		],
		'AWS-Security-Incident-Response': [
			'security-incident-response',
			'Security Incident Response',
			'incident response, breach, mandiant',
		],
	},
	'Management and monitoring': {
		'Amazon-CloudWatch': [
			'cloudwatch',
			'CloudWatch',
			'monitoring, logs, logging, metrics, alarms, alerts, dashboards, observability, cloud monitoring, cloud logging, stackdriver',
		],
		'AWS-CloudFormation': [
			'cloudformation',
			'CloudFormation',
			'cfn, infrastructure as code, iac, stack, templates, terraform, deployment manager, infrastructure manager',
		],
		'AWS-CloudTrail': [
			'cloudtrail',
			'CloudTrail',
			'audit logs, audit trail, api activity, cloud audit logs',
		],
		'AWS-Systems-Manager': [
			'systems-manager',
			'Systems Manager',
			'ssm, parameter store, session manager, patching, run command, vm manager',
		],
		'AWS-Organizations': [
			'organizations',
			'Organizations',
			'organisations, multi-account, accounts, scp, service control policy, resource manager',
		],
		'AWS-Control-Tower': [
			'control-tower',
			'Control Tower',
			'landing zone, governance, multi-account',
		],
		'AWS-Config': [
			'config',
			'Config',
			'configuration history, compliance rules, resource inventory, cloud asset inventory',
		],
		'AWS-Auto-Scaling': ['auto-scaling', 'Auto Scaling', 'autoscaling, scaling policy, scale out'],
		'AWS-Application-Auto-Scaling': [
			'application-auto-scaling',
			'Application Auto Scaling',
			'autoscaling, scaling policy',
		],
		'Amazon-Managed-Grafana': ['managed-grafana', 'Managed Grafana', 'amg, grafana, dashboards'],
		'Amazon-Managed-Service-for-Prometheus': [
			'managed-prometheus',
			'Managed Prometheus',
			'amp, prometheus, metrics, managed service for prometheus',
		],
		'AWS-Distro-for-OpenTelemetry': [
			'distro-for-opentelemetry',
			'Distro for OpenTelemetry',
			'adot, opentelemetry, otel, tracing, telemetry',
		],
		'AWS-AppConfig': ['appconfig', 'AppConfig', 'feature flags, configuration, remote config'],
		'AWS-Trusted-Advisor': [
			'trusted-advisor',
			'Trusted Advisor',
			'best practice checks, cost optimisation, recommender',
		],
		'AWS-Health-Dashboard': [
			'health-dashboard',
			'Health Dashboard',
			'aws health, service status, status page, outages, service health',
		],
		'AWS-Service-Catalog': [
			'service-catalog',
			'Service Catalog',
			'approved products, self service',
		],
		'AWS-Chatbot': [
			'chatbot',
			'Chatbot',
			'chatops, slack notifications, teams notifications, q developer in chat',
		],
		'AWS-User-Notifications': ['user-notifications', 'User Notifications', 'notifications, alerts'],
		'AWS-Management-Console': [
			'management-console',
			'Management Console',
			'aws console, web console',
		],
		'AWS-Console-Mobile-Application': [
			'console-mobile-app',
			'Console Mobile App',
			'mobile app, aws console app',
		],
		'AWS-Resource-Explorer': [
			'resource-explorer',
			'Resource Explorer',
			'search resources, inventory, cloud asset inventory',
		],
		'AWS-Resilience-Hub': [
			'resilience-hub',
			'Resilience Hub',
			'resilience, rto, rpo, availability',
		],
		'AWS-License-Manager': ['license-manager', 'License Manager', 'licences, software licences'],
		'AWS-Launch-Wizard': ['launch-wizard', 'Launch Wizard', 'deployment wizard, sap, sql server'],
		'AWS-Proton': ['proton', 'Proton', 'platform engineering, service templates'],
		'AWS-Well-Architected-Tool': [
			'well-architected-tool',
			'Well-Architected Tool',
			'wa tool, architecture review, well-architected framework',
		],
		'AWS-Telco-Network-Builder': [
			'telco-network-builder',
			'Telco Network Builder',
			'tnb, telecom, 5g',
		],
		'AWS-DevOps-Agent': [
			'devops-agent',
			'DevOps Agent',
			'ai agent, sre agent, incident investigation',
		],
		'AWS-Backint-Agent': ['backint-agent', 'Backint Agent', 'sap hana backup, sap'],
		'AWS-Service-Management-Connector': [
			'service-management-connector',
			'Service Management Connector',
			'servicenow, jira service management, itsm',
		],
		'AWS-Partner-Central': ['partner-central', 'Partner Central', 'partners, partner network'],
		'AWS-Sustainability': ['sustainability', 'Sustainability', 'carbon footprint, emissions'],
	},
	'Developer tools': {
		'AWS-CodePipeline': [
			'codepipeline',
			'CodePipeline',
			'ci/cd, cicd, pipeline, continuous delivery, deployment pipeline, cloud deploy',
		],
		'AWS-CodeBuild': [
			'codebuild',
			'CodeBuild',
			'ci, ci/cd, build, build server, continuous integration, cloud build',
		],
		'AWS-CodeDeploy': [
			'codedeploy',
			'CodeDeploy',
			'cd, ci/cd, deployment, continuous deployment, blue/green, cloud deploy',
		],
		'AWS-CodeCommit': [
			'codecommit',
			'CodeCommit',
			'git, source control, repository, repo, version control, cloud source repositories',
		],
		'AWS-CodeArtifact': [
			'codeartifact',
			'CodeArtifact',
			'package registry, npm registry, maven, pypi, packages, artifact registry',
		],
		'AWS-X-Ray': ['x-ray', 'X-Ray', 'xray, tracing, distributed tracing, traces, apm, cloud trace'],
		'AWS-Cloud-Development-Kit': [
			'cdk',
			'CDK',
			'cloud development kit, infrastructure as code, iac, typescript infrastructure, pulumi',
		],
		'AWS-Command-Line-Interface': [
			'cli',
			'AWS CLI',
			'command line, command line interface, terminal, gcloud',
		],
		'AWS-CloudShell': ['cloudshell', 'CloudShell', 'terminal, browser shell, cloud shell'],
		'AWS-Cloud9': [
			'cloud9',
			'Cloud9',
			'ide, code editor, development environment, cloud workstations',
		],
		'AWS-Tools-and-SDKs': ['sdks', 'Tools and SDKs', 'sdk, aws sdk, boto3, client library'],
		'AWS-Infrastructure-Composer': [
			'infrastructure-composer',
			'Infrastructure Composer',
			'application composer, visual builder, sam, infrastructure as code',
		],
		'AWS-Fault-Injection-Service': [
			'fault-injection-service',
			'Fault Injection Service',
			'fis, fault injection simulator, chaos engineering, chaos testing',
		],
		'Amazon-CodeCatalyst': ['codecatalyst', 'CodeCatalyst', 'devops, project templates, ci/cd'],
		'AWS-Cloud-Control-API': ['cloud-control-api', 'Cloud Control API', 'resource api, crud api'],
		'Amazon-Corretto': ['corretto', 'Corretto', 'java, jdk, openjdk'],
	},
	Analytics: {
		'Amazon-Athena': [
			'athena',
			'Athena',
			'query s3, sql queries, serverless sql, presto, trino, bigquery',
		],
		'Amazon-Redshift': [
			'redshift',
			'Redshift',
			'data warehouse, warehouse, olap, analytics database, sql analytics, bigquery',
		],
		'AWS-Glue': [
			'glue',
			'Glue',
			'etl, data integration, data catalog, spark jobs, data pipeline, dataflow, data fusion',
		],
		'Amazon-Kinesis': [
			'kinesis',
			'Kinesis',
			'streaming, data stream, stream processing, real-time data, pub/sub, dataflow',
		],
		'Amazon-Kinesis-Data-Streams': [
			'kinesis-data-streams',
			'Kinesis Data Streams',
			'kds, stream, event stream, streaming, pub/sub',
		],
		'Amazon-Data-Firehose': [
			'firehose',
			'Data Firehose',
			'firehose, kinesis firehose, kinesis data firehose, delivery stream, streaming ingestion',
		],
		'Amazon-OpenSearch-Service': [
			'opensearch',
			'OpenSearch',
			'elasticsearch, elastic search, search, search engine, full-text search, vector search, log analytics, kibana, elk, vertex ai search',
		],
		'Amazon-EMR': [
			'emr',
			'EMR',
			'elastic mapreduce, spark, hadoop, hive, big data, map reduce, dataproc',
		],
		'Amazon-Managed-Streaming-for-Apache-Kafka': [
			'msk',
			'MSK',
			'managed streaming for kafka, kafka, apache kafka, event streaming, message broker, managed kafka',
		],
		'Amazon-Managed-Service-for-Apache-Flink': [
			'managed-flink',
			'Managed Flink',
			'flink, apache flink, kinesis data analytics, stream processing, dataflow',
		],
		'AWS-Lake-Formation': [
			'lake-formation',
			'Lake Formation',
			'data lake, data governance, biglake, dataplex',
		],
		'Amazon-SageMaker': [
			'sagemaker',
			'SageMaker',
			'machine learning, ml, data and ai platform, unified studio, lakehouse, vertex ai',
		],
		'Amazon-DataZone': [
			'datazone',
			'DataZone',
			'data catalogue, data catalog, data governance, dataplex',
		],
		'AWS-Glue-DataBrew': [
			'glue-databrew',
			'Glue DataBrew',
			'databrew, data preparation, data cleaning, dataprep',
		],
		'Amazon-CloudSearch': ['cloudsearch', 'CloudSearch', 'search, search engine, full-text search'],
		'AWS-Clean-Rooms': ['clean-rooms', 'Clean Rooms', 'data clean room, data collaboration'],
		'AWS-Data-Exchange': [
			'data-exchange',
			'Data Exchange',
			'third-party data, data marketplace, analytics hub',
		],
		'AWS-Entity-Resolution': [
			'entity-resolution',
			'Entity Resolution',
			'record matching, deduplication',
		],
		'Amazon-FinSpace': ['finspace', 'FinSpace', 'financial data, kdb'],
	},
	'Artificial intelligence': {
		'Amazon-Bedrock': [
			'bedrock',
			'Bedrock',
			'llm, large language model, generative ai, genai, foundation models, ai, claude, rag, embeddings, knowledge base, guardrails, vertex ai, gemini',
		],
		'Amazon-Bedrock-AgentCore': [
			'bedrock-agentcore',
			'Bedrock AgentCore',
			'agentcore, ai agent, agents, agent runtime, mcp, agent engine',
		],
		'Amazon-SageMaker-AI': [
			'sagemaker-ai',
			'SageMaker AI',
			'machine learning, ml, model training, model hosting, inference, notebooks, vertex ai',
		],
		'Amazon-Q': [
			'q',
			'Amazon Q',
			'q developer, q business, ai assistant, coding assistant, gemini code assist, gemini enterprise',
		],
		'Amazon-Nova': ['nova', 'Nova', 'llm, foundation model, amazon titan, gemini'],
		'Amazon-Rekognition': [
			'rekognition',
			'Rekognition',
			'image recognition, computer vision, face detection, vision ai, cloud vision',
		],
		'Amazon-Textract': [
			'textract',
			'Textract',
			'ocr, document scanning, extract text, forms, document ai',
		],
		'Amazon-Transcribe': [
			'transcribe',
			'Transcribe',
			'speech to text, transcription, speech recognition, stt, asr',
		],
		'Amazon-Polly': ['polly', 'Polly', 'text to speech, tts, voice, speech synthesis'],
		'Amazon-Translate': [
			'translate',
			'Translate',
			'translation, languages, localisation, cloud translation',
		],
		'Amazon-Comprehend': [
			'comprehend',
			'Comprehend',
			'nlp, natural language processing, sentiment analysis, text analysis, natural language api',
		],
		'Amazon-Lex': ['lex', 'Lex', 'chatbot, conversational ai, voice bot, dialogflow'],
		'Amazon-Kendra': [
			'kendra',
			'Kendra',
			'enterprise search, search, document search, vertex ai search',
		],
		'Amazon-Personalize': [
			'personalize',
			'Personalize',
			'recommendations, recommendation engine, personalisation, recommendations ai',
		],
		'Amazon-Forecast': [
			'forecast',
			'Forecast',
			'forecasting, time series forecasting, predictions',
		],
		'Amazon-Fraud-Detector': ['fraud-detector', 'Fraud Detector', 'fraud detection, fraud'],
		'Amazon-Augmented-AI-A2I': ['a2i', 'Augmented AI', 'a2i, human review, human in the loop'],
		'Amazon-SageMaker-Ground-Truth': [
			'sagemaker-ground-truth',
			'SageMaker Ground Truth',
			'data labelling, data labeling, annotation, training data',
		],
		'Amazon-SageMaker-Studio-Lab': [
			'sagemaker-studio-lab',
			'SageMaker Studio Lab',
			'jupyter, notebooks, colab',
		],
		'Amazon-CodeGuru': ['codeguru', 'CodeGuru', 'code review, profiler, static analysis'],
		'Amazon-CodeWhisperer': [
			'codewhisperer',
			'CodeWhisperer',
			'coding assistant, code completion, q developer',
		],
		'Amazon-DevOps-Guru': ['devops-guru', 'DevOps Guru', 'anomaly detection, aiops, operations'],
		'Amazon-Comprehend-Medical': [
			'comprehend-medical',
			'Comprehend Medical',
			'medical text, healthcare nlp, clinical text',
		],
		'AWS-HealthLake': ['healthlake', 'HealthLake', 'fhir, health records, healthcare api'],
		'AWS-HealthImaging': ['healthimaging', 'HealthImaging', 'dicom, medical images'],
		'AWS-HealthOmics': ['healthomics', 'HealthOmics', 'genomics, bioinformatics, omics'],
		'AWS-HealthScribe': ['healthscribe', 'HealthScribe', 'clinical notes, medical transcription'],
		'Amazon-Lookout-for-Vision': [
			'lookout-for-vision',
			'Lookout for Vision',
			'defect detection, visual inspection',
		],
		'Amazon-Lookout-for-Equipment': [
			'lookout-for-equipment',
			'Lookout for Equipment',
			'predictive maintenance, anomaly detection',
		],
		'Amazon-Monitron': [
			'monitron',
			'Monitron',
			'predictive maintenance, sensors, machine monitoring',
		],
		'AWS-App-Studio': ['app-studio', 'App Studio', 'low code, no code, internal tools, appsheet'],
		'AWS-Panorama': ['panorama', 'Panorama', 'computer vision at the edge, cameras'],
		'AWS-DeepRacer': ['deepracer', 'DeepRacer', 'reinforcement learning, racing car'],
		'AWS-Neuron': ['neuron', 'Neuron', 'inferentia, trainium, ml chips, tpu'],
		'Amazon-Elastic-Inference': [
			'elastic-inference',
			'Elastic Inference',
			'gpu inference, inference',
		],
		'AWS-Elemental-Inference': [
			'elemental-inference',
			'Elemental Inference',
			'video ai, media inference',
		],
		'AWS-Deep-Learning-AMIs': [
			'deep-learning-amis',
			'Deep Learning AMIs',
			'dlami, gpu image, machine learning image',
		],
		'AWS-Deep-Learning-Containers': [
			'deep-learning-containers',
			'Deep Learning Containers',
			'dlc, machine learning containers',
		],
		'PyTorch-on-AWS': ['pytorch', 'PyTorch', 'machine learning framework, deep learning'],
		'TensorFlow-on-AWS': ['tensorflow', 'TensorFlow', 'machine learning framework, deep learning'],
		'Apache-MXNet-on-AWS': ['mxnet', 'MXNet', 'apache mxnet, machine learning framework'],
	},
	'Front end and mobile': {
		'AWS-Amplify': [
			'amplify',
			'Amplify',
			'frontend hosting, web hosting, static site, mobile backend, vercel, firebase hosting, firebase',
		],
		'Amazon-Location-Service': [
			'location-service',
			'Location Service',
			'maps, geocoding, geofencing, tracking, google maps',
		],
		'AWS-Device-Farm': [
			'device-farm',
			'Device Farm',
			'mobile testing, app testing, real devices, browser testing, firebase test lab',
		],
	},
	'Business applications': {
		'Amazon-Simple-Email-Service': [
			'ses',
			'SES',
			'email, simple email service, mail, send email, transactional email, smtp, inbound email, sendgrid',
		],
		'Amazon-Quick': [
			'quicksight',
			'QuickSight',
			'amazon quicksight, amazon quick suite, quick suite, business intelligence, bi, dashboards, reports, data visualisation, looker, looker studio',
		],
		'Amazon-Pinpoint': [
			'pinpoint',
			'Pinpoint',
			'marketing campaigns, push notifications, sms, email campaigns, customer engagement',
		],
		'AWS-End-User-Messaging': [
			'end-user-messaging',
			'End User Messaging',
			'sms, text messages, whatsapp, push notifications, twilio',
		],
		'Amazon-Connect': [
			'connect',
			'Connect',
			'contact centre, call centre, contact center, call center, phone, customer service, contact center ai',
		],
		'Amazon-Chime': ['chime', 'Chime', 'video calls, meetings, video conferencing, google meet'],
		'Amazon-Chime-SDK': ['chime-sdk', 'Chime SDK', 'video calls, webrtc, voice, real-time video'],
		'Amazon-WorkMail': ['workmail', 'WorkMail', 'email hosting, mailbox, calendar, gmail'],
		'Amazon-WorkDocs': ['workdocs', 'WorkDocs', 'documents, file sharing, google drive'],
		'Amazon-WorkDocs-SDK': ['workdocs-sdk', 'WorkDocs SDK', 'documents, file sharing'],
		'Amazon-Pinpoint-APIs': ['pinpoint-apis', 'Pinpoint APIs', 'sms, push notifications'],
		'AWS-Wickr': ['wickr', 'Wickr', 'encrypted messaging, secure chat'],
		'AWS-Supply-Chain': ['supply-chain', 'Supply Chain', 'inventory, logistics'],
		'AWS-AppFabric': ['appfabric', 'AppFabric', 'saas security, saas observability'],
	},
	'Migration and transfer': {
		'AWS-DataSync': [
			'datasync',
			'DataSync',
			'data transfer, file sync, data migration, storage transfer service',
		],
		'AWS-Transfer-Family': [
			'transfer-family',
			'Transfer Family',
			'sftp, ftp, ftps, as2, file transfer',
		],
		'AWS-Application-Migration-Service': [
			'application-migration-service',
			'Application Migration Service',
			'mgn, lift and shift, rehost, server migration, cloudendure, migrate to virtual machines',
		],
		'AWS-Application-Discovery-Service': [
			'application-discovery-service',
			'Application Discovery Service',
			'server inventory, migration planning',
		],
		'AWS-Migration-Evaluator': [
			'migration-evaluator',
			'Migration Evaluator',
			'business case, migration cost, tso logic, migration center',
		],
		'AWS-Mainframe-Modernization': [
			'mainframe-modernization',
			'Mainframe Modernization',
			'mainframe, cobol, modernisation',
		],
		'AWS-Transform': [
			'transform',
			'Transform',
			'ai migration, modernisation, code transformation, .net',
		],
		'AWS-Data-Transfer-Terminal': [
			'data-transfer-terminal',
			'Data Transfer Terminal',
			'offline data transfer, upload facility',
		],
	},
	'Internet of things': {
		'AWS-IoT-Core': [
			'iot-core',
			'IoT Core',
			'iot, internet of things, mqtt, mqtt broker, devices, connected devices',
		],
		'AWS-IoT-Greengrass': [
			'iot-greengrass',
			'IoT Greengrass',
			'greengrass, edge runtime, edge computing, iot edge',
		],
		'AWS-IoT-Device-Management': [
			'iot-device-management',
			'IoT Device Management',
			'device fleet, ota updates',
		],
		'AWS-IoT-Device-Defender': [
			'iot-device-defender',
			'IoT Device Defender',
			'device security, iot security',
		],
		'AWS-IoT-Events': ['iot-events', 'IoT Events', 'device events, sensor events'],
		'AWS-IoT-SiteWise': ['iot-sitewise', 'IoT SiteWise', 'industrial iot, factory data, opc ua'],
		'AWS-IoT-TwinMaker': ['iot-twinmaker', 'IoT TwinMaker', 'digital twin, 3d model'],
		'AWS-IoT-FleetWise': ['iot-fleetwise', 'IoT FleetWise', 'vehicle data, connected cars'],
		'AWS-IoT-ExpressLink': [
			'iot-expresslink',
			'IoT ExpressLink',
			'iot modules, connectivity module',
		],
		FreeRTOS: ['freertos', 'FreeRTOS', 'rtos, real-time operating system, microcontroller, esp32'],
	},
	Media: {
		'AWS-Elemental-MediaConvert': [
			'mediaconvert',
			'MediaConvert',
			'video transcoding, transcode, video encoding, ffmpeg, transcoder api',
		],
		'AWS-Elemental-MediaLive': [
			'medialive',
			'MediaLive',
			'live video, live streaming, live encoding, live stream api',
		],
		'AWS-Elemental-MediaPackage': [
			'mediapackage',
			'MediaPackage',
			'video packaging, hls, dash, drm, video origin',
		],
		'AWS-Elemental-MediaConnect': ['mediaconnect', 'MediaConnect', 'video transport, broadcast'],
		'AWS-Elemental-MediaStore': ['mediastore', 'MediaStore', 'video storage, media storage'],
		'AWS-Elemental-MediaTailor': [
			'mediatailor',
			'MediaTailor',
			'ad insertion, video ads, video stitcher',
		],
		'Amazon-Interactive-Video-Service': [
			'ivs',
			'Interactive Video Service',
			'ivs, live streaming, twitch, low latency video, live video',
		],
		'Amazon-Kinesis-Video-Streams': [
			'kinesis-video-streams',
			'Kinesis Video Streams',
			'kvs, camera streams, video ingestion, webrtc, vision ai streams',
		],
		'AWS-Deadline-Cloud': ['deadline-cloud', 'Deadline Cloud', 'render farm, rendering, vfx'],
		'AWS-Elemental-Live': [
			'elemental-live',
			'Elemental Live',
			'live encoding, on-premises encoder',
		],
		'AWS-Elemental-Server': ['elemental-server', 'Elemental Server', 'video processing server'],
		'AWS-Elemental-Link': ['elemental-link', 'Elemental Link', 'video input device'],
		'AWS-Elemental-Conductor': [
			'elemental-conductor',
			'Elemental Conductor',
			'video orchestration',
		],
		'AWS-Elemental-Delta': ['elemental-delta', 'Elemental Delta', 'video delivery'],
		'AWS-Elemental-Appliances-&-Software': [
			'elemental-appliances',
			'Elemental Appliances and Software',
			'on-premises video',
		],
		'AWS-Thinkbox-Deadline': [
			'thinkbox-deadline',
			'Thinkbox Deadline',
			'render farm, render manager',
		],
		'AWS-Thinkbox-Frost': ['thinkbox-frost', 'Thinkbox Frost', 'particle meshing'],
		'AWS-Thinkbox-Krakatoa': ['thinkbox-krakatoa', 'Thinkbox Krakatoa', 'particle rendering'],
		'AWS-Thinkbox-Stoke': ['thinkbox-stoke', 'Thinkbox Stoke', 'particle simulation'],
		'AWS-Thinkbox-XMesh': ['thinkbox-xmesh', 'Thinkbox XMesh', 'mesh caching'],
	},
	'End user computing': {
		'Amazon-WorkSpaces': [
			'workspaces',
			'WorkSpaces',
			'virtual desktop, vdi, daas, desktop, appstream, workspaces applications',
		],
	},
	'Cost management': {
		'AWS-Cost-Explorer': [
			'cost-explorer',
			'Cost Explorer',
			'costs, billing, spending, bill, cost management',
		],
		'AWS-Budgets': ['budgets', 'Budgets', 'budget alerts, billing alarm, costs, spending limit'],
		'AWS-Cost-and-Usage-Report': [
			'cost-and-usage-report',
			'Cost and Usage Report',
			'cur, billing export, billing data',
		],
		'AWS-Billing-Conductor': ['billing-conductor', 'Billing Conductor', 'billing, chargeback'],
		'Savings-Plans': ['savings-plans', 'Savings Plans', 'discounts, committed use discounts'],
		'Reserved-Instance-Reporting': [
			'reserved-instance-reporting',
			'Reserved Instance Reporting',
			'ri, reserved instances',
		],
		'AWS-FinOps-Agent': ['finops-agent', 'FinOps Agent', 'ai agent, cost optimisation'],
	},
	Games: {
		'Amazon-GameLift-Servers': [
			'gamelift',
			'GameLift Servers',
			'gamelift, game servers, multiplayer, matchmaking',
		],
		'Amazon-GameLift-Streams': [
			'gamelift-streams',
			'GameLift Streams',
			'game streaming, cloud gaming',
		],
		'Open-3D-Engine': ['open-3d-engine', 'Open 3D Engine', 'o3de, lumberyard, game engine'],
	},
	'Blockchain, quantum and satellite': {
		'Amazon-Managed-Blockchain': [
			'managed-blockchain',
			'Managed Blockchain',
			'blockchain, ethereum, hyperledger, web3, blockchain node engine',
		],
		'Amazon-Braket': ['braket', 'Braket', 'quantum computing, quantum, quantum engine'],
		'AWS-Ground-Station': ['ground-station', 'Ground Station', 'satellite, space'],
	},
	'Customer enablement': {
		'AWS-Support': ['support', 'Support', 'aws support, support tickets, help'],
		'AWS-rePost': ['repost', 're:Post', 'repost, questions, community, forum'],
		'AWS-rePost-Private': ['repost-private', 're:Post Private', 'private forum'],
		'AWS-Managed-Services': ['managed-services', 'Managed Services', 'ams, managed operations'],
		'AWS-Professional-Services': [
			'professional-services',
			'Professional Services',
			'proserve, consulting',
		],
		'AWS-Training-Certification': [
			'training-and-certification',
			'Training and Certification',
			'training, certification, courses, exams',
		],
		'AWS-IQ': ['iq', 'AWS IQ', 'freelancers, experts'],
		'AWS-Activate': ['activate', 'Activate', 'startups, startup credits'],
	},
};

/** Keyed by the folder name in the pack of current core product icons. */
export const GcpCoreIcons: Record<string, string> = {
	'AI Hypercomputer': 'ai-hypercomputer',
	AlloyDB: 'alloydb',
	Anthos: 'anthos',
	Apigee: 'apigee',
	BigQuery: 'bigquery',
	'Cloud Run': 'cloud-run',
	'Cloud SQL': 'cloud-sql',
	'Cloud Spanner': 'spanner',
	'Cloud Storage': 'cloud-storage',
	'Compute Engine': 'compute-engine',
	'Distributed Cloud': 'distributed-cloud',
	GKE: 'gke',
	Hyperdisk: 'hyperdisk',
	Looker: 'looker',
	Mandiant: 'mandiant',
	'Security Command Center': 'security-command-center',
	'Security Operations': 'security-operations',
	'Threat Intelligence': 'threat-intelligence',
	'Vertex AI': 'vertex-ai',
};

/**
 * Keyed by where the icon comes from: `core:` for a product with its own current icon, `legacy:` for
 * one that only has an older icon, and `category:` for one that Google draws with the icon of its
 * category. A category icon can be used by several products, so the id follows the colon there.
 */
export const GcpServices: ServiceTable = {
	Compute: {
		'core:Cloud Run': [
			'cloud-run',
			'Cloud Run',
			'serverless containers, containers, serverless, cloud run service, cloud run job, web service, docker, fargate, app runner, lambda',
		],
		'legacy:cloud_functions': [
			'cloud-functions',
			'Cloud Functions',
			'cloud run functions, gcf, serverless function, function, faas, functions as a service, firebase functions, lambda',
		],
		'core:Compute Engine': [
			'compute-engine',
			'Compute Engine',
			'gce, google compute engine, virtual machine, vm, instance, server, compute, ec2',
		],
		'legacy:app_engine': [
			'app-engine',
			'App Engine',
			'gae, google app engine, paas, platform as a service, web app hosting, elastic beanstalk',
		],
		'legacy:batch': ['batch', 'Batch', 'batch jobs, batch processing, hpc, aws batch'],
		'legacy:cloud_gpu': ['cloud-gpu', 'Cloud GPU', 'gpu, nvidia, accelerator, graphics card'],
		'legacy:cloud_tpu': [
			'cloud-tpu',
			'Cloud TPU',
			'tpu, tensor processing unit, ai accelerator, trainium',
		],
		'legacy:vmware_engine': [
			'vmware-engine',
			'VMware Engine',
			'gcve, google cloud vmware engine, vmware, vsphere, elastic vmware service',
		],
		'legacy:bare_metal_solutions': [
			'bare-metal',
			'Bare Metal Solution',
			'bare metal, dedicated server, physical server, oracle',
		],
		'legacy:gce_systems_management': [
			'vm-manager',
			'VM Manager',
			'patch management, os config, os inventory, systems manager',
		],
	},
	Containers: {
		'core:GKE': [
			'gke',
			'GKE',
			'google kubernetes engine, kubernetes engine, kubernetes, k8s, managed kubernetes, containers, container orchestration, gke autopilot, eks',
		],
		'legacy:artifact_registry': [
			'artifact-registry',
			'Artifact Registry',
			'gar, container registry, docker registry, docker images, image registry, package registry, npm registry, ecr, codeartifact',
		],
		'legacy:container_registry': [
			'container-registry',
			'Container Registry',
			'gcr, docker registry, docker images, image registry, ecr',
		],
		'legacy:container_optimized_os': [
			'container-optimized-os',
			'Container-Optimized OS',
			'cos, container os, linux, bottlerocket',
		],
		'legacy:anthos_service_mesh': [
			'cloud-service-mesh',
			'Cloud Service Mesh',
			'anthos service mesh, asm, service mesh, istio, envoy, app mesh',
		],
		'legacy:anthos_config_management': [
			'config-sync',
			'Config Sync',
			'anthos config management, acm, gitops, policy controller, argo cd',
		],
	},
	Storage: {
		'core:Cloud Storage': [
			'cloud-storage',
			'Cloud Storage',
			'gcs, google cloud storage, gcs bucket, object storage, bucket, blob storage, files, storage, static website, file uploads, data lake, s3',
		],
		'legacy:persistent_disk': [
			'persistent-disk',
			'Persistent Disk',
			'pd, block storage, disk, volume, ssd, hard drive, ebs',
		],
		'core:Hyperdisk': [
			'hyperdisk',
			'Hyperdisk',
			'block storage, disk, volume, high performance disk, ebs',
		],
		'legacy:filestore': [
			'filestore',
			'Filestore',
			'nfs, file storage, shared file system, network drive, efs',
		],
		'legacy:local_ssd': [
			'local-ssd',
			'Local SSD',
			'nvme, scratch disk, ephemeral disk, instance store',
		],
		'category:Storage:backup-and-dr': [
			'backup-and-dr',
			'Backup and DR',
			'backup, backups, disaster recovery, restore, aws backup',
		],
		'category:Storage:netapp-volumes': [
			'netapp-volumes',
			'NetApp Volumes',
			'netapp, nas, smb, nfs, fsx',
		],
		'category:Storage:managed-lustre': [
			'managed-lustre',
			'Managed Lustre',
			'lustre, parallel file system, hpc storage, parallelstore, fsx for lustre',
		],
	},
	Databases: {
		'core:Cloud SQL': [
			'cloud-sql',
			'Cloud SQL',
			'database, sql database, relational database, postgres, postgresql, mysql, sql server, managed database, rds',
		],
		'legacy:firestore': [
			'firestore',
			'Firestore',
			'cloud firestore, nosql, nosql database, document database, database, firebase database, realtime database, dynamodb, documentdb',
		],
		'core:Cloud Spanner': [
			'spanner',
			'Spanner',
			'cloud spanner, database, relational database, distributed sql, global database, aurora dsql, aurora',
		],
		'legacy:bigtable': [
			'bigtable',
			'Bigtable',
			'cloud bigtable, wide column, nosql, key-value store, hbase, time series, dynamodb, keyspaces',
		],
		'core:AlloyDB': [
			'alloydb',
			'AlloyDB',
			'alloydb for postgresql, postgres, postgresql, database, relational database, aurora',
		],
		'legacy:memorystore': [
			'memorystore',
			'Memorystore',
			'cache, redis, valkey, memcached, in-memory cache, in-memory database, session store, elasticache',
		],
		'legacy:datastore': [
			'datastore',
			'Datastore',
			'cloud datastore, nosql, document database, dynamodb',
		],
		'legacy:database_migration_service': [
			'database-migration-service',
			'Database Migration Service',
			'dms, database migration, replication',
		],
		'category:Databases:oracle-database': [
			'oracle-database',
			'Oracle Database@Google Cloud',
			'oracle, exadata, oracle database at google cloud',
		],
	},
	Networking: {
		'legacy:cloud_load_balancing': [
			'cloud-load-balancing',
			'Cloud Load Balancing',
			'load balancer, load balancing, lb, glb, google load balancer, reverse proxy, application load balancer, elb, alb, nlb',
		],
		'legacy:cloud_cdn': [
			'cloud-cdn',
			'Cloud CDN',
			'cdn, content delivery network, edge cache, cloudfront',
		],
		'legacy:cloud_dns': [
			'cloud-dns',
			'Cloud DNS',
			'dns, domain name system, nameserver, route 53, route53',
		],
		'legacy:virtual_private_cloud': [
			'virtual-private-cloud',
			'Virtual Private Cloud',
			'vpc, private network, network, virtual network, vnet, vpc network',
		],
		'legacy:cloud_nat': [
			'cloud-nat',
			'Cloud NAT',
			'nat, nat gateway, network address translation, outbound internet, egress',
		],
		'legacy:cloud_firewall_rules': [
			'cloud-firewall',
			'Cloud Firewall',
			'firewall, firewall rules, cloud next generation firewall, cloud ngfw, ngfw, security group, network firewall',
		],
		'legacy:cloud_vpn': ['cloud-vpn', 'Cloud VPN', 'vpn, ipsec, ha vpn, tunnel, site-to-site vpn'],
		'legacy:cloud_router': ['cloud-router', 'Cloud Router', 'router, bgp, dynamic routing'],
		'legacy:cloud_routes': ['cloud-routes', 'Cloud Routes', 'routes, route table, routing'],
		'legacy:cloud_interconnect': [
			'cloud-interconnect',
			'Cloud Interconnect',
			'dedicated interconnect, dedicated connection, leased line, private connection, direct connect',
		],
		'legacy:partner_interconnect': [
			'partner-interconnect',
			'Partner Interconnect',
			'interconnect, hosted connection, direct connect',
		],
		'legacy:cloud_external_ip_addresses': [
			'external-ip',
			'External IP address',
			'static ip, public ip, ip address, elastic ip',
		],
		'legacy:private_service_connect': [
			'private-service-connect',
			'Private Service Connect',
			'psc, private endpoint, privatelink, vpc endpoint',
		],
		'legacy:private_connectivity': [
			'private-service-access',
			'Private Service Access',
			'private services access, private google access, private connection, vpc peering',
		],
		'legacy:service_discovery': [
			'service-directory',
			'Service Directory',
			'service discovery, service registry, cloud map',
		],
		'legacy:traffic_director': [
			'traffic-director',
			'Traffic Director',
			'service mesh, xds, envoy control plane, app mesh',
		],
		'legacy:cloud_media_edge': [
			'media-cdn',
			'Media CDN',
			'cdn, video delivery, streaming cdn, cloudfront',
		],
		'legacy:cloud_domains': [
			'cloud-domains',
			'Cloud Domains',
			'domain registration, domain registrar, domains, route 53',
		],
		'legacy:network_connectivity_center': [
			'network-connectivity-center',
			'Network Connectivity Center',
			'ncc, hub and spoke, network hub, transit gateway, cloud wan',
		],
		'legacy:network_intelligence_center': [
			'network-intelligence-center',
			'Network Intelligence Center',
			'network monitoring, network troubleshooting, reachability analyzer',
		],
		'legacy:connectivity_test': [
			'connectivity-tests',
			'Connectivity Tests',
			'network testing, reachability analyzer',
		],
		'legacy:network_topology': ['network-topology', 'Network Topology', 'network map'],
		'legacy:performance_dashboard': [
			'performance-dashboard',
			'Performance Dashboard',
			'network performance, latency',
		],
		'legacy:network_security': [
			'network-security',
			'Network Security',
			'secure network, tls policy',
		],
		'legacy:premium_network_tier': [
			'premium-network-tier',
			'Premium Network Tier',
			'premium tier, global accelerator',
		],
		'legacy:standard_network_tier': [
			'standard-network-tier',
			'Standard Network Tier',
			'standard tier, regional network',
		],
		'legacy:network_tiers': ['network-tiers', 'Network Service Tiers', 'network tier'],
		'category:Networking:secure-web-proxy': [
			'secure-web-proxy',
			'Secure Web Proxy',
			'swp, egress proxy, web gateway, forward proxy, proxy',
		],
	},
	'Application integration': {
		'legacy:pubsub': [
			'pubsub',
			'Pub/Sub',
			'cloud pub/sub, pub sub, queue, message queue, message bus, messaging, topic, subscription, event streaming, event bus, sns, sqs, kinesis',
		],
		'legacy:cloud_scheduler': [
			'cloud-scheduler',
			'Cloud Scheduler',
			'cron, cron job, scheduler, schedule, scheduled job, timer, eventbridge scheduler',
		],
		'legacy:cloud_tasks': [
			'cloud-tasks',
			'Cloud Tasks',
			'task queue, queue, job queue, background jobs, async tasks, delayed jobs, sqs',
		],
		'legacy:eventarc': [
			'eventarc',
			'Eventarc',
			'event bus, events, event router, triggers, event-driven, message bus, eventbridge',
		],
		'legacy:workflows': [
			'workflows',
			'Workflows',
			'workflow, workflow engine, orchestration, state machine, step functions',
		],
		'legacy:cloud_api_gateway': [
			'api-gateway',
			'API Gateway',
			'cloud api gateway, api management, rest api, api proxy, api, server api',
		],
		'core:Apigee': [
			'apigee',
			'Apigee',
			'api management, api gateway, api proxy, api portal, developer portal',
		],
		'legacy:cloud_endpoints': [
			'cloud-endpoints',
			'Cloud Endpoints',
			'api management, openapi, esp, api gateway',
		],
		'category:Integration Services:application-integration': [
			'application-integration',
			'Application Integration',
			'ipaas, saas integration, connect apps, appflow',
		],
		'legacy:connectors': [
			'connectors',
			'Integration Connectors',
			'connectors, serverless vpc access, vpc connector, saas connectors',
		],
		'legacy:cloud_apis': ['cloud-apis', 'Cloud APIs', 'google apis, api services, client library'],
		'legacy:api': ['api', 'API', 'rest api, endpoint, web api'],
	},
	'Security and identity': {
		'legacy:identity_and_access_management': [
			'iam',
			'IAM',
			'identity and access management, cloud iam, permissions, roles, policies, access control, service account, authorisation, authorization',
		],
		'legacy:secret_manager': [
			'secret-manager',
			'Secret Manager',
			'secrets, secret, passwords, credentials, api keys, vault, secrets manager, parameter store',
		],
		'legacy:cloud_armor': [
			'cloud-armor',
			'Cloud Armor',
			'waf, web application firewall, ddos, ddos protection, firewall, rate limiting, bot protection, shield',
		],
		'legacy:identity-aware_proxy': [
			'iap',
			'Identity-Aware Proxy',
			'iap, identity aware proxy, zero trust, login, ztna, internal apps, verified access',
		],
		'legacy:identity_platform': [
			'identity-platform',
			'Identity Platform',
			'login, sign in, sign up, authentication, auth, oauth, oidc, users, gcip, firebase auth, cognito',
		],
		'legacy:key_management_service': [
			'kms',
			'Cloud KMS',
			'kms, key management service, encryption, encryption keys, keys, cmek',
		],
		'legacy:certificate_manager': [
			'certificate-manager',
			'Certificate Manager',
			'certificate, certificates, ssl, tls, https, managed certificate, acm',
		],
		'legacy:certificate_authority_service': [
			'certificate-authority-service',
			'Certificate Authority Service',
			'cas, certificate authority, private ca, pki',
		],
		'core:Security Command Center': [
			'security-command-center',
			'Security Command Center',
			'scc, threat detection, security posture, vulnerabilities, compliance, cspm, security hub, guardduty',
		],
		'core:Security Operations': [
			'security-operations',
			'Google SecOps',
			'secops, security operations, chronicle, siem, soar, security logs, security lake',
		],
		'core:Threat Intelligence': [
			'threat-intelligence',
			'Threat Intelligence',
			'google threat intelligence, virustotal, threat feed',
		],
		'core:Mandiant': ['mandiant', 'Mandiant', 'incident response, threat intelligence, consulting'],
		'category:Security Identity:recaptcha': [
			'recaptcha',
			'reCAPTCHA',
			'recaptcha enterprise, captcha, bot protection, spam, bots, turnstile',
		],
		'category:Security Identity:model-armor': [
			'model-armor',
			'Model Armor',
			'llm security, prompt injection, ai safety, bedrock guardrails',
		],
		'legacy:workload_identity_pool': [
			'workload-identity',
			'Workload Identity Federation',
			'workload identity pool, wif, oidc federation, keyless, github actions login, iam roles anywhere',
		],
		'legacy:data_loss_prevention_api': [
			'sensitive-data-protection',
			'Sensitive Data Protection',
			'cloud dlp, dlp, data loss prevention, pii, sensitive data, macie',
		],
		'legacy:beyondcorp': [
			'beyondcorp',
			'Chrome Enterprise Premium',
			'beyondcorp, beyondcorp enterprise, zero trust, ztna',
		],
		'legacy:access_context_manager': [
			'access-context-manager',
			'Access Context Manager',
			'access levels, vpc service controls, context-aware access',
		],
		'legacy:managed_service_for_microsoft_active_directory': [
			'managed-microsoft-ad',
			'Managed Microsoft AD',
			'managed service for microsoft active directory, active directory, ldap, directory service',
		],
		'legacy:binary_authorization': [
			'binary-authorization',
			'Binary Authorization',
			'image signing, supply chain security, trusted images, signer',
		],
		'legacy:cloud_ids': ['cloud-ids', 'Cloud IDS', 'intrusion detection, ids, threat detection'],
		'legacy:cloud_hsm': ['cloud-hsm', 'Cloud HSM', 'hsm, hardware security module, cloudhsm'],
		'legacy:cloud_ekm': ['cloud-ekm', 'Cloud EKM', 'external key manager, external keys'],
		'legacy:web_security_scanner': [
			'web-security-scanner',
			'Web Security Scanner',
			'cloud security scanner, vulnerability scanning, inspector',
		],
		'legacy:web_risk': ['web-risk', 'Web Risk', 'malicious urls, safe browsing, phishing'],
		'legacy:phishing_protection': ['phishing-protection', 'Phishing Protection', 'phishing'],
		'legacy:policy_analyzer': [
			'policy-analyzer',
			'Policy Analyzer',
			'iam policies, access analyzer',
		],
		'legacy:assured_workloads': [
			'assured-workloads',
			'Assured Workloads',
			'compliance, data residency, sovereignty, control tower',
		],
		'legacy:key_access_justifications': [
			'key-access-justifications',
			'Key Access Justifications',
			'key access, encryption keys',
		],
		'legacy:security_key_enforcement': [
			'security-keys',
			'Security keys',
			'titan security key, mfa, 2fa, two-factor, passkey, security key enforcement',
		],
		'legacy:risk_manager': ['risk-manager', 'Risk Manager', 'cyber insurance, risk'],
	},
	'Management and monitoring': {
		'legacy:cloud_monitoring': [
			'cloud-monitoring',
			'Cloud Monitoring',
			'monitoring, metrics, alerts, alarms, dashboards, observability, uptime checks, stackdriver, cloudwatch',
		],
		'legacy:cloud_logging': [
			'cloud-logging',
			'Cloud Logging',
			'logs, logging, log explorer, log sink, stackdriver, cloudwatch logs, cloudwatch',
		],
		'legacy:trace': [
			'cloud-trace',
			'Cloud Trace',
			'tracing, distributed tracing, traces, latency, x-ray',
		],
		'legacy:error_reporting': [
			'error-reporting',
			'Error Reporting',
			'errors, exceptions, crash reports, sentry',
		],
		'legacy:profiler': [
			'cloud-profiler',
			'Cloud Profiler',
			'profiler, performance profiling, cpu profile',
		],
		'category:Observability:observability': [
			'observability',
			'Google Cloud Observability',
			'cloud operations, operations suite, stackdriver, observability, monitoring, cloudwatch',
		],
		'legacy:cloud_audit_logs': [
			'cloud-audit-logs',
			'Cloud Audit Logs',
			'audit logs, audit trail, cloudtrail',
		],
		'category:Observability:managed-prometheus': [
			'managed-prometheus',
			'Managed Prometheus',
			'managed service for prometheus, prometheus, gmp, metrics',
		],
		'legacy:cloud_asset_inventory': [
			'cloud-asset-inventory',
			'Cloud Asset Inventory',
			'asset inventory, resource inventory, aws config, resource explorer',
		],
		'legacy:billing': [
			'billing',
			'Cloud Billing',
			'billing, costs, bill, budgets, spending, cost management, cost explorer',
		],
		'legacy:quotas': ['quotas', 'Quotas', 'cloud quotas, limits, service quotas'],
		'legacy:cloud_deployment_manager': [
			'deployment-manager',
			'Deployment Manager',
			'cloud deployment manager, infrastructure as code, iac, templates, cloudformation',
		],
		'category:Management Tools:infrastructure-manager': [
			'infrastructure-manager',
			'Infrastructure Manager',
			'infra manager, terraform, infrastructure as code, iac, cloudformation',
		],
		'category:Management Tools:app-hub': [
			'app-hub',
			'App Hub',
			'application inventory, app design center',
		],
		'legacy:cloud_shell': [
			'cloud-shell',
			'Cloud Shell',
			'terminal, browser shell, gcloud, gcloud cli, command line, cloudshell',
		],
		'legacy:catalog': ['service-catalog', 'Service Catalog', 'private catalog, approved products'],
		'category:Marketplace:marketplace': [
			'marketplace',
			'Google Cloud Marketplace',
			'marketplace, third-party software, aws marketplace',
		],
	},
	'Developer tools': {
		'legacy:cloud_build': [
			'cloud-build',
			'Cloud Build',
			'ci, ci/cd, cicd, build, build server, continuous integration, pipeline, codebuild, codepipeline',
		],
		'legacy:cloud_deploy': [
			'cloud-deploy',
			'Cloud Deploy',
			'cd, ci/cd, continuous delivery, deployment, deployment pipeline, codedeploy',
		],
		'legacy:cloud_code': [
			'cloud-code',
			'Cloud Code',
			'ide plugin, vs code, intellij, developer tools',
		],
		'category:Developer Tools:cloud-workstations': [
			'cloud-workstations',
			'Cloud Workstations',
			'ide, development environment, cloud9',
		],
		'category:Developer Tools:secure-source-manager': [
			'secure-source-manager',
			'Secure Source Manager',
			'git, source control, repository, cloud source repositories, codecommit',
		],
		'category:Developer Tools:gemini-code-assist': [
			'gemini-code-assist',
			'Gemini Code Assist',
			'coding assistant, code completion, duet ai, gemini cli, q developer, copilot',
		],
		'legacy:cloud_test_lab': [
			'firebase-test-lab',
			'Firebase Test Lab',
			'test lab, mobile testing, app testing, device farm',
		],
	},
	'Data analytics': {
		'core:BigQuery': [
			'bigquery',
			'BigQuery',
			'bq, big query, data warehouse, warehouse, olap, sql analytics, analytics database, bigquery ml, redshift, athena, snowflake',
		],
		'legacy:dataflow': [
			'dataflow',
			'Dataflow',
			'apache beam, beam, etl, stream processing, streaming, batch processing, data pipeline, glue, managed flink',
		],
		'legacy:dataproc': [
			'dataproc',
			'Dataproc',
			'spark, apache spark, hadoop, hive, big data, managed service for apache spark, emr',
		],
		'legacy:cloud_composer': [
			'cloud-composer',
			'Cloud Composer',
			'airflow, composer, apache airflow, managed airflow, dag, data pipeline, workflow, mwaa',
		],
		'core:Looker': [
			'looker',
			'Looker',
			'business intelligence, bi, dashboards, reports, data visualisation, quicksight',
		],
		'legacy:data_studio': [
			'looker-studio',
			'Looker Studio',
			'data studio, google data studio, dashboards, reports, data visualisation, quicksight',
		],
		'legacy:datastream': [
			'datastream',
			'Datastream',
			'change data capture, cdc, replication, database replication, dms',
		],
		'legacy:dataplex': [
			'dataplex',
			'Dataplex',
			'dataplex universal catalog, data governance, data catalogue, data mesh, lake formation, datazone',
		],
		'legacy:data_catalog': [
			'data-catalog',
			'Data Catalog',
			'data catalogue, metadata, data discovery, glue data catalog',
		],
		'legacy:cloud_data_fusion': [
			'data-fusion',
			'Cloud Data Fusion',
			'etl, elt, data integration, cdap, visual pipeline, glue',
		],
		'legacy:dataprep': [
			'dataprep',
			'Dataprep',
			'data preparation, data cleaning, trifacta, glue databrew',
		],
		'category:Data Analytics:dataform': [
			'dataform',
			'Dataform',
			'sql transformations, dbt, elt, data modelling, sqlx',
		],
		'category:Data Analytics:managed-kafka': [
			'managed-kafka',
			'Managed Kafka',
			'managed service for apache kafka, kafka, apache kafka, event streaming, message broker, msk',
		],
		'category:Data Analytics:biglake': [
			'biglake',
			'BigLake',
			'data lake, lakehouse, iceberg, lake formation',
		],
		'legacy:dataproc_metastore': [
			'dataproc-metastore',
			'Dataproc Metastore',
			'hive metastore, metastore, biglake metastore',
		],
		'legacy:analytics_hub': [
			'analytics-hub',
			'Analytics Hub',
			'bigquery sharing, data sharing, data marketplace, data exchange',
		],
	},
	'Artificial intelligence': {
		'core:Vertex AI': [
			'vertex-ai',
			'Vertex AI',
			'vertex, gemini, gemini api, gemini enterprise agent platform, llm, large language model, generative ai, genai, ai, machine learning, ml, model training, model garden, embeddings, vector search, ai platform, bedrock, sagemaker',
		],
		'category:Agents:agent-engine': [
			'agent-engine',
			'Agent Engine',
			'vertex ai agent engine, vertex ai agent builder, agent builder, ai agent, agents, agent runtime, adk, agent development kit, bedrock agentcore',
		],
		'category:Agents:gemini-enterprise': [
			'gemini-enterprise',
			'Gemini Enterprise',
			'agentspace, google agentspace, ai assistant, enterprise search, q business',
		],
		'category:AI _ Machine Learning:vertex-ai-search': [
			'vertex-ai-search',
			'Vertex AI Search',
			'discovery engine, enterprise search, search, rag, vector search, kendra, opensearch',
		],
		'category:AI _ Machine Learning:colab-enterprise': [
			'colab-enterprise',
			'Colab Enterprise',
			'colab, notebook, jupyter, vertex ai workbench, sagemaker notebook',
		],
		'legacy:document_ai': [
			'document-ai',
			'Document AI',
			'ocr, document scanning, extract text, forms, invoice parsing, textract',
		],
		'legacy:cloud_vision_api': [
			'cloud-vision',
			'Cloud Vision',
			'vision api, vision ai, image recognition, computer vision, ocr, face detection, rekognition',
		],
		'legacy:speech-to-text': [
			'speech-to-text',
			'Speech-to-Text',
			'speech to text, transcription, speech recognition, stt, asr, transcribe',
		],
		'legacy:text-to-speech': [
			'text-to-speech',
			'Text-to-Speech',
			'text to speech, tts, voice, speech synthesis, polly',
		],
		'legacy:cloud_translation_api': [
			'cloud-translation',
			'Cloud Translation',
			'translation api, translation, google translate, languages, localisation, translate',
		],
		'legacy:cloud_natural_language_api': [
			'natural-language',
			'Natural Language API',
			'cloud natural language, nlp, sentiment analysis, text analysis, comprehend',
		],
		'legacy:video_intelligence_api': [
			'video-intelligence',
			'Video Intelligence API',
			'video analysis, object tracking, rekognition video',
		],
		'legacy:dialogflow': [
			'dialogflow',
			'Dialogflow',
			'chatbot, conversational ai, voice bot, dialogflow es, lex',
		],
		'legacy:dialogflow_cx': [
			'dialogflow-cx',
			'Dialogflow CX',
			'conversational agents, chatbot, conversational ai, voice bot, lex',
		],
		'legacy:dialogflow_insights': [
			'conversational-insights',
			'Conversational Insights',
			'ccai insights, contact center ai insights, call analytics',
		],
		'legacy:contact_center_ai': [
			'contact-center-ai',
			'Contact Center AI',
			'ccai, customer engagement suite, contact centre, call centre, call center, connect',
		],
		'legacy:agent_assist': [
			'agent-assist',
			'Agent Assist',
			'contact centre, call centre, live agents',
		],
		'legacy:automl': [
			'automl',
			'AutoML',
			'automl vision, automl tables, custom models, no code ml',
		],
		'core:AI Hypercomputer': [
			'ai-hypercomputer',
			'AI Hypercomputer',
			'ai infrastructure, supercomputer, gpu cluster, tpu, ultraclusters',
		],
		'legacy:recommendations_ai': [
			'recommendations-ai',
			'Recommendations AI',
			'recommendations, recommendation engine, personalisation, personalize',
		],
		'legacy:retail_api': [
			'vertex-ai-search-for-commerce',
			'Vertex AI Search for commerce',
			'retail api, retail search, product search, ecommerce',
		],
		'legacy:visual_inspection': [
			'visual-inspection',
			'Visual Inspection AI',
			'defect detection, lookout for vision',
		],
		'legacy:media_translation_api': [
			'media-translation',
			'Media Translation API',
			'audio translation, live translation, subtitles',
		],
		'legacy:tensorflow_enterprise': [
			'tensorflow-enterprise',
			'TensorFlow Enterprise',
			'tensorflow',
		],
		'legacy:cloud_jobs_api': [
			'talent-solution',
			'Cloud Talent Solution',
			'jobs api, job search, recruiting',
		],
	},
	'Hybrid and multicloud': {
		'core:Anthos': [
			'anthos',
			'Anthos',
			'gke enterprise, hybrid cloud, multicloud, fleet management, eks anywhere',
		],
		'core:Distributed Cloud': [
			'distributed-cloud',
			'Distributed Cloud',
			'gdc, google distributed cloud, on-premises, edge, air-gapped, hybrid cloud, outposts',
		],
		'legacy:gke_on-prem': [
			'gke-on-prem',
			'GKE on-premises',
			'gke on-prem, on-premises kubernetes, gke on vmware, gke on bare metal, eks anywhere',
		],
	},
	Migration: {
		'legacy:transfer': [
			'storage-transfer-service',
			'Storage Transfer Service',
			'data transfer, file sync, data migration, copy s3, datasync',
		],
		'legacy:transfer_appliance': [
			'transfer-appliance',
			'Transfer Appliance',
			'offline data transfer, data migration, snowball',
		],
		'legacy:data_transfer': [
			'bigquery-data-transfer',
			'BigQuery Data Transfer Service',
			'data transfer, scheduled imports, saas data, appflow',
		],
		'legacy:migrate_for_compute_engine': [
			'migrate-to-virtual-machines',
			'Migrate to Virtual Machines',
			'migrate for compute engine, velostrata, lift and shift, server migration, application migration service',
		],
		'legacy:migrate_for_anthos': [
			'migrate-to-containers',
			'Migrate to Containers',
			'migrate for anthos, containerise, modernisation',
		],
		'category:Migration:migration-center': [
			'migration-center',
			'Migration Center',
			'migration planning, migration cost, migration evaluator',
		],
	},
	'Industry, maps and media': {
		'legacy:google_maps_platform': [
			'google-maps',
			'Google Maps Platform',
			'maps, google maps, maps api, places api, geocoding, directions, location service',
		],
		'legacy:cloud_optimization_ai_-_fleet_routing_api': [
			'route-optimization',
			'Route Optimization API',
			'cloud fleet routing, fleet routing, delivery routes, travelling salesman',
		],
		'legacy:fleet_engine': [
			'fleet-engine',
			'Fleet Engine',
			'vehicle tracking, deliveries, mobility',
		],
		'category:Maps & Geospatial:earth-engine': [
			'earth-engine',
			'Earth Engine',
			'google earth engine, satellite imagery, geospatial',
		],
		'category:Media Services:transcoder': [
			'transcoder',
			'Transcoder API',
			'video transcoding, transcode, video encoding, mediaconvert',
		],
		'category:Media Services:live-stream': [
			'live-stream',
			'Live Stream API',
			'live video, live streaming, medialive',
		],
		'category:Media Services:video-stitcher': [
			'video-stitcher',
			'Video Stitcher API',
			'ad insertion, video ads, mediatailor',
		],
		'legacy:cloud_healthcare_api': [
			'healthcare-api',
			'Cloud Healthcare API',
			'fhir, hl7, dicom, health records, healthlake',
		],
		'legacy:healthcare_nlp_api': [
			'healthcare-nlp',
			'Healthcare Natural Language API',
			'medical text, clinical text, comprehend medical',
		],
		'legacy:iot_core': [
			'iot-core',
			'IoT Core',
			'cloud iot core, iot, internet of things, mqtt, devices',
		],
		'category:Web3:blockchain-node-engine': [
			'blockchain-node-engine',
			'Blockchain Node Engine',
			'blockchain, ethereum, web3, managed blockchain',
		],
		'legacy:quantum_engine': [
			'quantum-engine',
			'Quantum Engine',
			'quantum computing, cirq, braket',
		],
	},
};

/** Icons in the legacy pack that nobody would draw: retired, renamed, or part of the console itself. */
export const SkippedGcpLegacy: string[] = [
	'administration',
	'advanced_agent_modeling',
	'advanced_solutions_lab',
	'ai_hub',
	'ai_platform',
	'ai_platform_unified',
	'api_analytics',
	'api_monetization',
	'apigee_sense',
	'asset_inventory',
	'automl_natural_language',
	'automl_tables',
	'automl_translation',
	'automl_video_intelligence',
	'automl_vision',
	'cloud_for_marketing',
	'cloud_generic',
	'cloud_healthcare_marketplace',
	'cloud_inference_api',
	'cloud_network',
	'cloud_optimization_ai',
	'cloud_run_for_anthos',
	'cloud_security_scanner',
	'configuration_management',
	'data_labeling',
	'data_layers',
	'data_qna',
	'datalab',
	'datapol',
	'datashare',
	'debugger',
	'developer_portal',
	'early_access_center',
	'financial_services_marketplace',
	'free_trial',
	'game_servers',
	'genomics',
	'home',
	'iot_edge',
	'kuberun',
	'launcher',
	'my_cloud',
	'onboarding',
	'os_configuration_management',
	'os_inventory_management',
	'os_patch_management',
	'partner_portal',
	'permissions',
	'producer_portal',
	'project',
	'real-world_insights',
	'release_notes',
	'runtime_config',
	'security',
	'security_health_advisor',
	'stackdriver',
	'stream_suite',
	'support',
	'tools_for_powershell',
	'user_preferences',
];
