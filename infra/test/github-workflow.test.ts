import { readFileSync } from "fs";
import { join } from "path";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const yaml = require("js-yaml");
const file = join(__dirname, "..", "..", ".github", "workflows", "deploy-java-api.yml");
const raw = readFileSync(file, "utf8");
const wf: any = (yaml.safeLoad ?? yaml.load)(raw);
const on = wf.on ?? wf[true as any];
const steps = (job: string): any[] => wf.jobs[job].steps;
const runs = (job: string): string[] => steps(job).filter((s) => s.run).map((s) => s.run as string);

describe("deploy-java-api workflow", () => {
  it("has the right triggers and path filters", () => {
    expect(on.workflow_dispatch).toBeDefined();
    expect(on.push.branches).toEqual(["main"]);
    expect(on.push.paths).toEqual(["backend/**", "infra/**", ".github/workflows/deploy-java-api.yml"]);
    expect(raw).not.toContain("pull_request_target");
  });

  it("uses minimal permissions", () => {
    expect(wf.permissions).toEqual({ "id-token": "write", contents: "read" });
    expect(raw).not.toMatch(/write-all|contents:\s*write/);
  });

  it("tests before deploying, with no AWS credentials in the test job", () => {
    const t = runs("test").join("\n");
    expect(t).toContain("./gradlew");
    expect(t).toContain("npm test");
    expect([].concat(wf.jobs.deploy.needs)).toContain("test");
    expect(JSON.stringify(steps("test"))).not.toContain("configure-aws-credentials");
  });

  it("deploys through the production environment with serialised runs", () => {
    expect(wf.jobs.deploy.environment).toBe("production");
    expect(wf.concurrency.group).toBeTruthy();
    expect(wf.concurrency["cancel-in-progress"]).toBe(false);
  });

  it("assumes the role through OIDC without long-lived keys", () => {
    const step = steps("deploy").find((s) => String(s.uses).startsWith("aws-actions/configure-aws-credentials"));
    expect(step.with["role-to-assume"]).toBe("${{ vars.AWS_DEPLOY_ROLE_ARN }}");
    expect(raw).not.toMatch(/aws-access-key-id|aws-secret-access-key|AWS_SECRET_ACCESS_KEY/i);
  });

  it("contains no plain secrets or account identifiers", () => {
    expect(raw).not.toMatch(/\b\d{12}\b/);
    expect(raw).not.toContain("arn:aws:");
    expect(raw).not.toMatch(/AKIA[0-9A-Z]{16}/);
    const uses = raw.match(/\$\{\{\s*secrets\.[A-Za-z_]+/g) ?? [];
    for (const u of uses) expect(u).toMatch(/secrets\.GITHUB_TOKEN/);
  });

  it("fails fast on missing variables before AWS access", () => {
    const names = ["AWS_REGION", "AWS_DEPLOY_ROLE_ARN", "CERTIFICATE_ARN", "DOMAIN_NAME"];
    for (const n of names) expect(raw).toContain(`vars.${n}`);
    const all = steps("deploy");
    const checkIdx = all.findIndex((s) => s.run && names.every((n) => s.run.includes(n)) && s.run.includes("exit 1"));
    const awsIdx = all.findIndex((s) => String(s.uses).startsWith("aws-actions/configure-aws-credentials"));
    expect(checkIdx).toBeGreaterThanOrEqual(0);
    expect(checkIdx).toBeLessThan(awsIdx);
  });

  it("runs cdk deploy with explicit args and no expressions inside run scripts", () => {
    const deploy = runs("deploy").find((r) => r.includes("cdk deploy"))!;
    for (const t of ["--require-approval never", "--outputs-file", "certificateArn", "domainName", "desiredCount"]) {
      expect(deploy).toContain(t);
    }
    for (const j of ["test", "deploy"]) for (const r of runs(j)) expect(r).not.toContain("${{");
  });

  it("smoke checks liveness with retries unless desiredCount is 0", () => {
    const step = steps("deploy").find((s) => s.run && s.run.includes("/actuator/health/liveness"));
    expect(step.run).toContain("AlbDnsName");
    expect(step.run).toContain("seq 1 30");
    expect(step.run).toContain("--max-time");
    expect(step.if).toContain("DESIRED_COUNT");
    expect(step.if).toContain("'0'");
  });

  it("pins every action to a full 40-hex commit SHA", () => {
    const uses = raw.match(/uses:\s*\S+/g) ?? [];
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u).toMatch(/@[0-9a-f]{40}$/);
    expect(raw).not.toContain("TODO(owner)");
  });
});
