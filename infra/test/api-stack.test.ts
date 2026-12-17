import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { ApiStack } from "../lib/api-stack";

const CERT = "arn:aws:acm:us-east-1:000000000000:certificate/00000000-0000-0000-0000-000000000000";

function synth(imageTag?: string) {
  const app = new cdk.App();
  const stack = new ApiStack(app, "TestStack", { certificateArn: CERT, imageTag });
  return { template: Template.fromStack(stack), json: JSON.stringify(Template.fromStack(stack).toJSON()) };
}
const { template, json } = synth();

describe("ApiStack", () => {
  it("creates ECR repo with scan on push, retained", () => {
    template.hasResourceProperties("AWS::ECR::Repository", {
      RepositoryName: "denotes-api",
      ImageScanningConfiguration: { ScanOnPush: true },
    });
    template.hasResource("AWS::ECR::Repository", { DeletionPolicy: "Retain" });
  });

  it("has an HTTPS listener with certificate and a 80 to 443 redirect", () => {
    template.hasResourceProperties("AWS::ElasticLoadBalancingV2::Listener", {
      Port: 443,
      Protocol: "HTTPS",
      Certificates: [{ CertificateArn: CERT }],
      SslPolicy: "ELBSecurityPolicy-TLS13-1-2-2021-06",
    });
    template.hasResourceProperties("AWS::ElasticLoadBalancingV2::Listener", {
      Port: 80,
      DefaultActions: [
        Match.objectLike({ Type: "redirect", RedirectConfig: Match.objectLike({ Protocol: "HTTPS", Port: "443" }) }),
      ],
    });
  });

  it("runs a Fargate service in private subnets without public IPs", () => {
    template.hasResourceProperties("AWS::ECS::Service", {
      LaunchType: "FARGATE",
      DeploymentConfiguration: Match.objectLike({ DeploymentCircuitBreaker: { Enable: true, Rollback: true } }),
      NetworkConfiguration: { AwsvpcConfiguration: Match.objectLike({ AssignPublicIp: "DISABLED" }) },
    });
    const subnets = template.findResources("AWS::EC2::Subnet");
    const privateSubnets = Object.values(subnets).filter((s: any) => JSON.stringify(s).includes("private"));
    expect(privateSubnets.length).toBe(2);
    template.resourceCountIs("AWS::EC2::NatGateway", 1);
  });

  it("creates two empty secrets and never embeds secret values", () => {
    const secrets = template.findResources("AWS::SecretsManager::Secret");
    expect(Object.keys(secrets)).toHaveLength(2);
    for (const s of Object.values(secrets) as any[]) {
      expect(s.Properties.SecretString).toBeUndefined();
      expect(s.Properties.GenerateSecretString).toBeUndefined();
    }
    const names = Object.values(secrets).map((s: any) => s.Properties.Name).sort();
    expect(names).toEqual(["denotes/api/java-api-secret", "denotes/api/mongodb-uri"]);
    expect(json).not.toMatch(/mongodb(\+srv)?:\/\//);
  });

  it("injects secrets via Secrets Manager references, not plain environment", () => {
    template.hasResourceProperties("AWS::ECS::TaskDefinition", {
      ContainerDefinitions: [
        Match.objectLike({
          Secrets: Match.arrayWith([Match.objectLike({ Name: "MONGODB_URI" }), Match.objectLike({ Name: "JAVA_API_SECRET" })]),
          Environment: Match.not(Match.arrayWith([Match.objectLike({ Name: "MONGODB_URI" })])),
        }),
      ],
    });
  });

  it("gives the task role no policies", () => {
    const taskDefs = Object.values(template.findResources("AWS::ECS::TaskDefinition")) as any[];
    const taskRoleRef = taskDefs[0].Properties.TaskRoleArn["Fn::GetAtt"][0];
    const policies = Object.values(template.findResources("AWS::IAM::Policy")) as any[];
    for (const p of policies) {
      const roles = (p.Properties.Roles ?? []).map((r: any) => r.Ref);
      expect(roles).not.toContain(taskRoleRef);
    }
    const role = template.findResources("AWS::IAM::Role")[taskRoleRef] as any;
    expect(role.Properties.Policies).toBeUndefined();
    expect(role.Properties.ManagedPolicyArns).toBeUndefined();
  });

  it("scopes the execution role to its repo, log group and the two secrets", () => {
    const execRoleRef = (Object.values(template.findResources("AWS::ECS::TaskDefinition")) as any[])[0]
      .Properties.ExecutionRoleArn["Fn::GetAtt"][0];
    const policy = (Object.values(template.findResources("AWS::IAM::Policy")) as any[]).find((p) =>
      (p.Properties.Roles ?? []).some((r: any) => r.Ref === execRoleRef)
    );
    expect(policy).toBeDefined();
    const statements = policy.Properties.PolicyDocument.Statement as any[];
    for (const st of statements) {
      const actions: string[] = ([] as string[]).concat(st.Action);
      if (actions.includes("ecr:GetAuthorizationToken")) {
        expect(actions).toEqual(["ecr:GetAuthorizationToken"]);
        continue;
      }
      expect(st.Resource).not.toBe("*");
    }
    const flat = JSON.stringify(statements);
    expect(flat).toContain("secretsmanager:GetSecretValue");
    expect(flat).not.toContain("secretsmanager:*");
  });

  it("keeps 30 day log retention", () => {
    template.hasResourceProperties("AWS::Logs::LogGroup", { RetentionInDays: 30 });
  });

  it("health checks liveness and exposes outputs", () => {
    template.hasResourceProperties("AWS::ElasticLoadBalancingV2::TargetGroup", {
      HealthCheckPath: "/actuator/health/liveness",
      Port: 8080,
    });
    for (const o of ["AlbDnsName", "RepositoryUri", "MongoUriSecretArn", "JavaApiSecretArn", "NatEipAddress"]) {
      expect(template.toJSON().Outputs[o]).toBeDefined();
    }
  });

  it("builds the image from the backend asset by default", () => {
    const defs = Object.values(template.findResources("AWS::ECS::TaskDefinition")) as any[];
    const image = JSON.stringify(defs[0].Properties.ContainerDefinitions[0].Image);
    expect(image).toContain("cdk-");
    expect(image).not.toContain("denotes-api:latest");
    expect(image).not.toMatch(/Ref.*Repo/);
  });

  it("uses the denotes-api ECR repo when imageTag is set", () => {
    const { json: tagged } = synth("v1");
    expect(tagged).toContain(":v1");
    const t = synth("v1").template;
    const defs = Object.values(t.findResources("AWS::ECS::TaskDefinition")) as any[];
    expect(JSON.stringify(defs[0].Properties.ContainerDefinitions[0].Image)).toContain("Repo");
  });
});
