# Proposal: java-aws-gha-deploy

## Problem Statement
The Java API (`backend/`) was pointed at Render (`java-render-deploy`). The owner has switched back to AWS and wants every deploy to run from GitHub Actions. The cloud sandbox has no Docker and its AWS keys are invalid, so nothing can be deployed from here. Deployment must happen in CI with no long-lived AWS keys. Render must be retired cleanly, because Render auto-deploys on every push to `main` while the Blueprint exists, which would cause a double deploy.

## Goals
- A GitHub Actions workflow tests `backend/` and `infra/`, then runs `cdk deploy` (which builds the Docker image asset) and smoke-checks the result.
- AWS access uses GitHub OIDC only, with a role trusted solely by this repo's `main` branch and the `production` environment, and with minimal permissions.
- A one-time CloudFormation template (run from AWS CloudShell) creates the OIDC provider (if absent) and the deploy role. `cdk bootstrap` is documented as a CloudShell one-liner.
- Render is retired: docs updated, `render.yaml` and its test deleted, the Render service deletion recommended.
- `infra/README.md` becomes an ordered owner runbook; other docs that mention Render are updated.
- Jest tests (no network) guard the workflow and the trust policy.

## Non-Goals
- No application behaviour change (no Next.js or Java code changes except the CDK image source in `infra/`).
- No Docker or AWS use inside the sandbox; nothing is deployed from here.
- No EventBridge crons, WAF, autoscaling, or a PR-preview environment.
- No new Java endpoints.

## Acceptance Criteria
- [ ] `.github/workflows/deploy-java-api.yml` triggers on `workflow_dispatch` and on push to `main` limited to `backend/**`, `infra/**` and the workflow file itself.
- [ ] Workflow-level `permissions` are exactly `id-token: write` and `contents: read`.
- [ ] A `test` job runs the Gradle build in `backend/` and `npm test` in `infra/`; a `deploy` job `needs: test`.
- [ ] The `deploy` job sets `environment: production`.
- [ ] A workflow `concurrency` group serialises deploys with `cancel-in-progress: false`.
- [ ] AWS auth uses `aws-actions/configure-aws-credentials` with `role-to-assume` from `vars.AWS_DEPLOY_ROLE_ARN`; the file contains no `aws-access-key-id`, `aws-secret-access-key` or `secrets.` reference to AWS keys, and no literal 12-digit account ID or ARN.
- [ ] Non-secret inputs come from `vars.AWS_REGION`, `vars.AWS_DEPLOY_ROLE_ARN`, `vars.CERTIFICATE_ARN`, `vars.DOMAIN_NAME`; the first step of the deploy job fails with a message naming each missing variable.
- [ ] `cdk deploy` runs with `--require-approval never`, `-c certificateArn`, `-c domainName`, and writes `--outputs-file`; the image is built from `backend/` as a CDK Docker image asset.
- [ ] A post-deploy step curls `/actuator/health/liveness` using the stack's `AlbDnsName` output with retries and fails the job if never healthy.
- [ ] A `desiredCount` input on `workflow_dispatch` (default `1`) allows the first deploy with `0` (secrets not yet filled); the smoke check is skipped when it is `0`.
- [ ] Every third-party `uses:` is pinned to a full 40-hex commit SHA with a version comment, OR (because SHAs cannot be verified from the sandbox) uses a version tag AND the repo carries an explicit owner task to pin them. See Background; the chosen state is tags plus the task.
- [ ] `infra/bootstrap/github-oidc-role.yaml` creates the OIDC provider conditionally (parameter `CreateOidcProvider`) and a role whose trust policy allows only `repo:scanfSingh/denotesCRUD:ref:refs/heads/main` and `repo:scanfSingh/denotesCRUD:environment:production`, with `aud` = `sts.amazonaws.com`, no wildcard in `sub`.
- [ ] The role's only permissions are `sts:AssumeRole` on `arn:aws:iam::<account>:role/cdk-*-deploy-role-*`, `file-publishing-role-*`, `image-publishing-role-*`, `lookup-role-*` (current account, qualifier `hnb659fds`), plus `cloudformation:DescribeStacks` for reading outputs. No `AdministratorAccess`, no `*` action.
- [ ] `render.yaml` and `app/__tests__/render-blueprint.test.ts` are deleted; `.vercelignore` no longer lists `render.yaml` and lists `.github`; `repo-exclusions.test.ts` is updated to match.
- [ ] The `PORT` fallback in `backend/src/main/resources/application.yml` and its test are unchanged.
- [ ] `infra/README.md` is an ordered runbook: CloudShell bootstrap, OIDC role stack, ACM certificate plus DNS validation, GitHub variables and `production` environment, first deploy, fill two Secrets Manager values, Atlas allowlist of `NatEipAddress`, CNAME `api.denotes.co.in` to `AlbDnsName`, readiness check, Vercel env vars (`JAVA_API_URL`, same `JAVA_API_SECRET`, `JAVA_API_TOPICS=true` first), then rollback and Render retirement.
- [ ] `backend/README.md`, `QUICK_START.md`, `FEATURE_FLAGS.md` and `.claude/skills/denotes-project/SKILL.md` no longer name Render as the target; the "Deploy on Render" section is replaced by a pointer to `infra/README.md`.
- [ ] Existing `infra` and root Jest suites, `tsc`, `./gradlew test` and `npm run build` still pass.

## Background
- `infra/` is a CDK app (`infra/bin/denotes-api.ts`, `infra/lib/api-stack.ts`): VPC with a fixed-EIP NAT, ECR repo `denotes-api`, Fargate service behind an ALB (443 with an ACM cert, 80 redirects), two empty Secrets Manager secrets, outputs `AlbDnsName`, `DomainName`, `RepositoryUri`, `MongoUriSecretArn`, `JavaApiSecretArn`, `NatEipAddress`. Context: required `certificateArn`, optional `domainName`, `desiredCount`, `imageTag`. Today the task image comes from the ECR repo by `imageTag` (default `latest`), so someone must `docker push` first. The requirement that `cdk deploy` builds the image asset therefore needs a small stack change (see design.md).
- Because the secrets start empty, a first deploy with `desiredCount=1` would fail health checks and roll back via the circuit breaker; hence the `desiredCount` input.
- `render.yaml` has `autoDeploy: true`, `branch: main`, `buildFilter: backend/**`; Render deploys on push to `main` while it exists. `.vercelignore` currently lists `backend`, `infra`, `render.yaml`.
- `.github/` does not exist; no workflows exist.
- Action SHAs: the sandbox cannot reach the GitHub API for `actions/*` or `aws-actions/*` (GitHub access refused), so full SHAs cannot be verified and MUST NOT be invented. The workflow uses version tags and a task for the owner to pin them (for example with `pinact` or `gh api repos/<owner>/<repo>/git/ref/tags/<tag>`).
