# Design: java-aws-gha-deploy

## Approach
One workflow with two jobs. `test` (no AWS access) runs `./gradlew build` in `backend/` and `npm ci && npm test` in `infra/`. `deploy` (`needs: test`, `environment: production`) validates the repository variables, assumes the OIDC role, runs `npx cdk deploy` from `infra/` and smoke-checks. The CDK stack changes the container image source to `ecs.ContainerImage.fromAsset("../backend")` (CDK builds and pushes it to the bootstrap asset repo), keeping `imageTag` as an override that still reads the `denotes-api` ECR repo. The `denotes-api` ECR repo stays (RETAIN) so nothing is destroyed.

A separate CloudFormation template, deployed once by the owner in CloudShell, creates the OIDC provider (conditional) and the deploy role. The role can only assume the CDK bootstrap roles; those hold the real deploy permissions (CloudFormation execution role), so the GitHub role never has admin.

Render decision: DELETE `render.yaml` and `render-blueprint.test.ts`. Reason: while the Blueprint file exists on `main`, a Render service (if still connected) keeps auto-deploying on each push, and a kept-but-unused file invites someone to re-sync it. Git history preserves it, and the PORT fallback (which makes the image work on any PaaS) remains. Also tell the owner to delete the Render service in the dashboard. Fewer files to keep honest.

## Impacted Files
| File | Change | Notes |
| ---- | ------ | ----- |
| `.github/workflows/deploy-java-api.yml` | add | Workflow described below |
| `infra/bootstrap/github-oidc-role.yaml` | add | CloudFormation: OIDC provider + role |
| `infra/lib/api-stack.ts` | modify | Image: `fromAsset("../backend")` unless `imageTag` set |
| `infra/bin/denotes-api.ts` | modify only if needed | Context unchanged (`certificateArn`, `domainName`, `desiredCount`, `imageTag`) |
| `infra/test/api-stack.test.ts` | modify | Assert image is an asset (image URI refs the bootstrap repo/`Fn::Sub`), `imageTag` override still uses ECR repo |
| `infra/test/github-workflow.test.ts` | add | Workflow assertions (runs under infra Jest, no network) |
| `infra/test/oidc-role-template.test.ts` | add | Trust policy and permission assertions |
| `infra/README.md` | rewrite | Owner runbook |
| `render.yaml` | delete | See Approach |
| `app/__tests__/render-blueprint.test.ts` | delete | Tests the deleted file |
| `app/__tests__/repo-exclusions.test.ts` | modify | Replace the `render.yaml` test with `.github` assertion; assert `render.yaml` is not listed |
| `.vercelignore` | modify | Remove `render.yaml`, add `.github` |
| `backend/README.md` | modify | Replace "Deploy on Render" with AWS pointer; `PORT` row: "Optional; wins over `SERVER_PORT` (PaaS compatibility)"; rotation note via Secrets Manager |
| `QUICK_START.md` | modify | Java backend line: AWS via GitHub Actions |
| `FEATURE_FLAGS.md` | modify | "deployed on AWS via GitHub Actions; see `infra/README.md`" |
| `.claude/skills/denotes-project/SKILL.md` | modify | Layout line: remove `render.yaml`, `infra/` is the deploy target, add `.github/workflows` |
| `backend/src/main/resources/application.yml`, `ServerPortTest.java` | none | PORT fallback kept |

## Data Model
None.

## Server Actions / API
None. (The smoke check calls `GET /actuator/health/liveness`, unauthenticated by existing design.)

## UI
None.

## Workflow shape (`deploy-java-api.yml`)
- `on`: `workflow_dispatch` with input `desiredCount` (string, default `"1"`); `push` to `branches: [main]` with `paths: ['backend/**', 'infra/**', '.github/workflows/deploy-java-api.yml']`.
- `permissions` (workflow level): `id-token: write`, `contents: read`.
- `concurrency`: `group: deploy-java-api`, `cancel-in-progress: false`.
- Job `test`: `actions/checkout`, `actions/setup-java` (temurin 21), `gradle/actions/setup-gradle`, `working-directory: backend` `./gradlew --no-daemon build`; `actions/setup-node` (Node 20, npm cache on `infra/package-lock.json`), `npm ci` and `npm test` in `infra`.
- Job `deploy` (`needs: test`, `environment: production`, `timeout-minutes: 45`):
  1. "Check required variables": `env` maps each of `AWS_REGION`, `AWS_DEPLOY_ROLE_ARN`, `CERTIFICATE_ARN`, `DOMAIN_NAME` from `${{ vars.* }}`; shell loop prints `::error::Missing GitHub repository variable: NAME (Settings > Secrets and variables > Actions > Variables)` for each empty one and exits 1. Also validates `desiredCount` is a non-negative integer.
  2. Checkout, setup-node, `npm ci` in `infra`.
  3. `aws-actions/configure-aws-credentials` with `role-to-assume: ${{ vars.AWS_DEPLOY_ROLE_ARN }}`, `aws-region: ${{ vars.AWS_REGION }}`, no key inputs.
  4. `npx cdk deploy DenotesApiStack --require-approval never -c certificateArn="$CERTIFICATE_ARN" -c domainName="$DOMAIN_NAME" -c desiredCount="$DESIRED_COUNT" --outputs-file cdk-outputs.json` (values passed via `env`, never interpolated into the script). Docker is available on `ubuntu-latest` for the asset build.
  5. Smoke check (skipped when `desiredCount` is `0`): read `AlbDnsName` from `cdk-outputs.json` with `node`/`jq`, then up to 30 attempts, 10 s apart: `curl -fsS --max-time 10 --connect-to "$DOMAIN_NAME:443:$ALB:443" "https://$DOMAIN_NAME/actuator/health/liveness"` (validates the ACM certificate for the real domain without needing DNS to be switched yet). Fail with a clear message after the last attempt.
  - `desiredCount` for push-triggered runs: defaults to `1` (`${{ inputs.desiredCount || '1' }}`).
- Third-party `uses:` are pinned to full commit SHAs with a version comment (resolved by the orchestrator via `git ls-remote`):
  - `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1`
  - `actions/setup-java@d1374f8ac74474200d16ef8ecee22c7ae7a51880 # v6.3.0`
  - `actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0`
  - `gradle/actions/setup-gradle@e8fca55a592a1b6a1217db26eec54c8faaf5aceb # v6.5.0`
  - `aws-actions/configure-aws-credentials@789683517d297d8e6dae7a179e3ab5483a61a739 # v6.3.3`
  Inputs used are the conventional ones (`distribution`/`java-version`, `node-version`/`cache`/`cache-dependency-path`, `role-to-assume`/`aws-region`); setup-gradle takes none.

## OIDC role template (`infra/bootstrap/github-oidc-role.yaml`)
- Parameters: `GitHubRepo` (default `scanfSingh/denotesCRUD`, AllowedPattern `^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$`, so no `*`), `Environment` (default `production`), `Branch` (default `main`), `CreateOidcProvider` (`true`/`false`, default `true`; owner sets `false` if the account already has `token.actions.githubusercontent.com`), `CdkQualifier` (default `hnb659fds`).
- `AWS::IAM::OIDCProvider` (conditional) with `Url: https://token.actions.githubusercontent.com`, `ClientIdList: [sts.amazonaws.com]`. (AWS no longer needs a thumbprint pin for this provider; omit `ThumbprintList` if the schema allows, else use the documented values and note it.) The role's provider ARN is `arn:${AWS::Partition}:iam::${AWS::AccountId}:oidc-provider/token.actions.githubusercontent.com` in both cases.
- Role `denotes-api-github-deploy`: `AssumeRolePolicyDocument` with `Action: sts:AssumeRoleWithWebIdentity`, `Principal.Federated` the provider ARN, `Condition.StringEquals`: `token.actions.githubusercontent.com:aud = sts.amazonaws.com` and `token.actions.githubusercontent.com:sub` list `[repo:<repo>:ref:refs/heads/<branch>, repo:<repo>:environment:<env>]`. Use `StringEquals` (not `StringLike`), no wildcards. Note: with a job using `environment: production`, GitHub issues the `environment:production` subject (not the ref), so both values are required.
- Inline policy: `sts:AssumeRole` on `arn:${Partition}:iam::${AccountId}:role/cdk-${CdkQualifier}-{deploy,file-publishing,image-publishing,lookup}-role-${AccountId}-*` (four explicit ARNs), and `cloudformation:DescribeStacks` on `arn:...:stack/DenotesApiStack/*` (to read outputs; CDK CLI also needs `ssm:GetParameter` on `/cdk-bootstrap/${CdkQualifier}/version` for the bootstrap version check, scoped to that parameter ARN). `MaxSessionDuration: 3600`. Output: `RoleArn`.
- Bootstrap one-liner (CloudShell): `npx cdk bootstrap aws://$(aws sts get-caller-identity --query Account --output text)/$AWS_REGION` (CloudShell uses the console region; owner sets `AWS_REGION=ap-south-1` or their chosen region). The regional stack must match the GitHub variable `AWS_REGION`, and the ACM certificate must be in the same region as the ALB.

## Feature Flag / Env
No app flags. New GitHub repository variables (non-secret): `AWS_REGION`, `AWS_DEPLOY_ROLE_ARN`, `CERTIFICATE_ARN`, `DOMAIN_NAME`. New GitHub environment: `production` (owner adds required reviewers; deployment branch policy limited to `main`). No GitHub secrets. Vercel env vars are unchanged (`JAVA_API_URL`, `JAVA_API_SECRET`, area flags); documented in the runbook.

## Risks and Notes
- Image asset: the ECS task needs the asset repo pull permission, which CDK grants automatically (execution role). The first deploy with `desiredCount=0` creates the service with no tasks; after secrets are filled, re-run the workflow with `desiredCount=1`.
- Moving from `fromEcrRepository` to `fromAsset` changes the task definition: on the first AWS deploy this is a new stack, so no live impact.
- Secrets values are never in the workflow; the two Secrets Manager secrets are filled by the owner with the AWS CLI.
