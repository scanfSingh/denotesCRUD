import * as path from "path";
import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as ecrAssets from "aws-cdk-lib/aws-ecr-assets";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as elbv2 from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";

export interface ApiStackProps extends cdk.StackProps {
  /** ACM certificate ARN for the ALB HTTPS listener (required). */
  certificateArn: string;
  /** Used for outputs only; the owner creates the DNS record. */
  domainName?: string;
  desiredCount?: number;
  /** Optional override: run this tag from the `denotes-api` ECR repo instead of building ../backend as an asset. */
  imageTag?: string;
}

export class ApiStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);

    const domainName = props.domainName ?? "api.denotes.co.in";

    // --- Network: private tasks behind one NAT gateway whose fixed EIP goes on the Atlas allowlist.
    const natEip = new ec2.CfnEIP(this, "NatEip", { domain: "vpc" });
    const vpc = new ec2.Vpc(this, "Vpc", {
      maxAzs: 2,
      natGateways: 1,
      natGatewayProvider: ec2.NatProvider.gateway({ eipAllocationIds: [natEip.attrAllocationId] }),
      subnetConfiguration: [
        { name: "public", subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
        { name: "private", subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS, cidrMask: 24 },
      ],
    });

    // --- Image repository
    const repo = new ecr.Repository(this, "Repo", {
      repositoryName: "denotes-api",
      imageScanOnPush: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      lifecycleRules: [{ maxImageCount: 10 }],
    });

    // --- Secrets: created WITHOUT values. The owner populates them with the AWS CLI.
    const mongoSecretCfn = new secretsmanager.CfnSecret(this, "MongoUriSecret", {
      name: "denotes/api/mongodb-uri",
      description: "MONGODB_URI for denotes-api (populate manually)",
    });
    const apiSecretCfn = new secretsmanager.CfnSecret(this, "JavaApiSecret", {
      name: "denotes/api/java-api-secret",
      description: "JAVA_API_SECRET shared with the web app (populate manually)",
    });
    const mongoSecret = secretsmanager.Secret.fromSecretCompleteArn(this, "MongoUriSecretRef", mongoSecretCfn.ref);
    const apiSecret = secretsmanager.Secret.fromSecretCompleteArn(this, "JavaApiSecretRef", apiSecretCfn.ref);

    // --- Logs
    const logGroup = new logs.LogGroup(this, "LogGroup", {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // --- ECS
    const cluster = new ecs.Cluster(this, "Cluster", { vpc });

    // Task role: the app calls no AWS APIs, so it has no permissions at all.
    const taskRole = new iam.Role(this, "TaskRole", {
      assumedBy: new iam.ServicePrincipal("ecs-tasks.amazonaws.com"),
    });

    const taskDef = new ecs.FargateTaskDefinition(this, "TaskDef", {
      cpu: 256,
      memoryLimitMiB: 512,
      taskRole,
      runtimePlatform: { cpuArchitecture: ecs.CpuArchitecture.X86_64, operatingSystemFamily: ecs.OperatingSystemFamily.LINUX },
    });

    taskDef.addContainer("api", {
      image: props.imageTag
        ? ecs.ContainerImage.fromEcrRepository(repo, props.imageTag)
        : ecs.ContainerImage.fromAsset(path.join(__dirname, "..", "..", "backend"), {
            platform: ecrAssets.Platform.LINUX_AMD64,
          }),
      portMappings: [{ containerPort: 8080 }],
      environment: {
        SERVER_PORT: "8080",
        LOG_LEVEL: "INFO",
      },
      secrets: {
        MONGODB_URI: ecs.Secret.fromSecretsManager(mongoSecret),
        JAVA_API_SECRET: ecs.Secret.fromSecretsManager(apiSecret),
      },
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: "api", logGroup }),
      healthCheck: {
        command: ["CMD-SHELL", "curl -fsS http://localhost:8080/actuator/health/liveness || exit 1"],
        interval: cdk.Duration.seconds(30),
        timeout: cdk.Duration.seconds(5),
        retries: 3,
        startPeriod: cdk.Duration.seconds(60),
      },
    });

    const service = new ecs.FargateService(this, "Service", {
      cluster,
      taskDefinition: taskDef,
      desiredCount: props.desiredCount ?? 1,
      assignPublicIp: false,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      circuitBreaker: { rollback: true },
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      healthCheckGracePeriod: cdk.Duration.seconds(90),
    });

    // --- ALB: 443 with the imported certificate, 80 redirects to 443.
    const alb = new elbv2.ApplicationLoadBalancer(this, "Alb", { vpc, internetFacing: true });
    const https = alb.addListener("Https", {
      port: 443,
      protocol: elbv2.ApplicationProtocol.HTTPS,
      certificates: [elbv2.ListenerCertificate.fromArn(props.certificateArn)],
      sslPolicy: elbv2.SslPolicy.RECOMMENDED_TLS,
      open: true,
    });
    https.addTargets("Api", {
      port: 8080,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [service],
      healthCheck: { path: "/actuator/health/liveness", healthyHttpCodes: "200" },
      deregistrationDelay: cdk.Duration.seconds(30),
    });
    alb.addListener("Http", {
      port: 80,
      open: true,
      defaultAction: elbv2.ListenerAction.redirect({ protocol: "HTTPS", port: "443", permanent: true }),
    });

    // --- Outputs
    new cdk.CfnOutput(this, "AlbDnsName", { value: alb.loadBalancerDnsName, description: `Point a CNAME for ${domainName} here` });
    new cdk.CfnOutput(this, "DomainName", { value: domainName });
    new cdk.CfnOutput(this, "RepositoryUri", { value: repo.repositoryUri });
    new cdk.CfnOutput(this, "MongoUriSecretArn", { value: mongoSecretCfn.ref });
    new cdk.CfnOutput(this, "JavaApiSecretArn", { value: apiSecretCfn.ref });
    new cdk.CfnOutput(this, "NatEipAddress", { value: natEip.ref, description: "Add to the Atlas IP access list" });
  }
}
