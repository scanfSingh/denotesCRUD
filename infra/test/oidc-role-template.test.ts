import { readFileSync } from "fs";
import { join } from "path";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const yaml = require("js-yaml");
const raw = readFileSync(join(__dirname, "..", "bootstrap", "github-oidc-role.yaml"), "utf8");
const tpl: any = (yaml.safeLoad ?? yaml.load)(raw);
const role = tpl.Resources.DeployRole.Properties;
const trust = role.AssumeRolePolicyDocument.Statement[0];
const SUB = "token.actions.githubusercontent.com:sub";
const AUD = "token.actions.githubusercontent.com:aud";

describe("github-oidc-role template", () => {
  it("trusts only web identity for the repo main ref and production environment", () => {
    expect(trust.Action).toBe("sts:AssumeRoleWithWebIdentity");
    expect(trust.Condition.StringLike).toBeUndefined();
    const eq = trust.Condition.StringEquals;
    expect(eq[AUD]).toBe("sts.amazonaws.com");
    expect(eq[SUB].map((s: any) => s["Fn::Sub"])).toEqual([
      "repo:${GitHubRepo}:ref:refs/heads/${Branch}",
      "repo:${GitHubRepo}:environment:${Environment}",
    ]);
    for (const s of eq[SUB]) expect(s["Fn::Sub"]).not.toContain("*");
  });

  it("restricts the repo parameter and defaults to this repo", () => {
    const p = tpl.Parameters.GitHubRepo;
    expect(p.Default).toBe("scanfSingh/denotesCRUD");
    const re = new RegExp(p.AllowedPattern);
    expect(re.test("scanfSingh/denotesCRUD")).toBe(true);
    expect(re.test("*/denotesCRUD")).toBe(false);
    expect(re.test("owner/*")).toBe(false);
    expect(re.test("*")).toBe(false);
  });

  it("is least privilege with no admin or wildcard actions", () => {
    expect(role.ManagedPolicyArns).toBeUndefined();
    const statements = role.Policies.flatMap((p: any) => p.PolicyDocument.Statement);
    const allowed = ["sts:AssumeRole", "cloudformation:DescribeStacks", "ssm:GetParameter"];
    for (const st of statements) {
      for (const a of [].concat(st.Action)) expect(allowed).toContain(a);
    }
    expect(JSON.stringify(statements)).not.toContain('"*"');
    const assume = statements.find((s: any) => s.Action === "sts:AssumeRole");
    expect(assume.Resource.map((r: any) => r["Fn::Sub"].split("role/")[1])).toEqual([
      "cdk-${CdkQualifier}-deploy-role-${AWS::AccountId}-*",
      "cdk-${CdkQualifier}-file-publishing-role-${AWS::AccountId}-*",
      "cdk-${CdkQualifier}-image-publishing-role-${AWS::AccountId}-*",
      "cdk-${CdkQualifier}-lookup-role-${AWS::AccountId}-*",
    ]);
  });

  it("creates the OIDC provider conditionally with the sts audience", () => {
    const prov = tpl.Resources.GitHubOidcProvider;
    expect(prov.Condition).toBeDefined();
    expect(prov.Properties.ClientIdList).toEqual(["sts.amazonaws.com"]);
    expect(tpl.Outputs.RoleArn).toBeDefined();
  });
});
