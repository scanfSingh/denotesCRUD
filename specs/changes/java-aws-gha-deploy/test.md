# Test Plan: java-aws-gha-deploy

Workflow/template tests live under `infra/test/` (run by `npm test` in `infra/`; the root Jest ignores `infra/`). They read files from disk only, no network.

## Coverage Map
| # | Acceptance criterion | Behaviour to assert | Test file | Mocks needed |
| - | -------------------- | ------------------- | --------- | ------------ |
| 1 | Triggers and path filters | `on` has `workflow_dispatch` and `push.branches == ["main"]`, `push.paths` equals exactly `backend/**`, `infra/**`, `.github/workflows/deploy-java-api.yml`; no `pull_request_target` | infra/test/github-workflow.test.ts | none (fs) |
| 2 | Permissions | Top-level `permissions` equals `{id-token: write, contents: read}`; no job escalates (no `write-all`, no `contents: write`) | infra/test/github-workflow.test.ts | none |
| 3 | test and deploy jobs | `test` runs `./gradlew` in `backend` and `npm test` in `infra`; `deploy.needs` includes `test` | infra/test/github-workflow.test.ts | none |
| 4 | Environment | `jobs.deploy.environment == "production"`; `test` job has no AWS credentials step | infra/test/github-workflow.test.ts | none |
| 5 | Concurrency | `concurrency.group` set and `cancel-in-progress == false` | infra/test/github-workflow.test.ts | none |
| 6 | OIDC, no long-lived keys | A `configure-aws-credentials` step has `with.role-to-assume` = `${{ vars.AWS_DEPLOY_ROLE_ARN }}`; raw text lacks `aws-access-key-id`, `aws-secret-access-key`, `AWS_SECRET_ACCESS_KEY` | infra/test/github-workflow.test.ts | none |
| 7 | No plain secrets | Raw text has no 12-digit account ID, no `arn:aws:` literal, no `AKIA[0-9A-Z]{16}`; every `${{ secrets.` use is only `GITHUB_TOKEN` (or none) | infra/test/github-workflow.test.ts | none |
| 8 | Variables and fail-fast | Workflow references `vars.AWS_REGION`, `vars.AWS_DEPLOY_ROLE_ARN`, `vars.CERTIFICATE_ARN`, `vars.DOMAIN_NAME`; a pre-AWS step names all four in its script and exits 1 | infra/test/github-workflow.test.ts | none |
| 9 | cdk deploy args | deploy script contains `cdk deploy`, `--require-approval never`, `--outputs-file`, `certificateArn`, `domainName`, `desiredCount`; no `${{ ` expression inside any `run:` body | infra/test/github-workflow.test.ts | none |
| 10 | Smoke check | A step curls `/actuator/health/liveness` with `AlbDnsName`, a retry loop, `--max-time`, and is conditional on desiredCount not being `0` | infra/test/github-workflow.test.ts | none |
| 11 | Action pinning | Each third-party `uses:` matches `@<40-hex>` OR matches `@v\d+` with a `TODO(owner)` comment on the same line (explicit gap: SHAs unverified) | infra/test/github-workflow.test.ts | none |
| 12 | Trust policy restricted | Role `AssumeRolePolicyDocument` uses `sts:AssumeRoleWithWebIdentity`, `StringEquals` sub list is exactly the main-ref and production-environment subjects for the repo parameter, `aud` is `sts.amazonaws.com`; no `*` in any `sub` value; no `StringLike` | infra/test/oidc-role-template.test.ts | none |
| 13 | Repo parameter cannot be a wildcard | `GitHubRepo` has an `AllowedPattern` that rejects `*` and defaults to `scanfSingh/denotesCRUD` | infra/test/oidc-role-template.test.ts | none |
| 14 | Least privilege | No `ManagedPolicyArns` containing `AdministratorAccess`; every statement action is `sts:AssumeRole`, `cloudformation:DescribeStacks` or `ssm:GetParameter`; no `"*"` action; AssumeRole resources are exactly the four CDK role patterns | infra/test/oidc-role-template.test.ts | none |
| 15 | Provider conditional | OIDC provider resource has `Condition` and `ClientIdList == [sts.amazonaws.com]` | infra/test/oidc-role-template.test.ts | none |
| 16 | Image built from asset | Synthesised task definition image is not the plain `latest` ECR repo URI; with context `imageTag=x`, image points at the `denotes-api` repo | infra/test/api-stack.test.ts | none (CDK `Template`, no Docker) |
| 17 | Render retired | `render.yaml` and `render-blueprint.test.ts` do not exist; `.vercelignore` lacks `render.yaml` and has `.github`, `backend`, `infra` | app/__tests__/repo-exclusions.test.ts | none |
| 18 | PORT fallback kept | Existing `ServerPortTest.java` still passes (`./gradlew test`) | backend (existing) | none |
| 19 | Docs | Runbook step order and no "Render" as the target in the four named docs | infra/test/docs.test.ts (small, optional) or reviewer reading | none |

## Notes
- Gaps, to be recorded as explicit by the reviewer: (a) the workflow cannot be executed here (no Docker, invalid AWS keys), so real OIDC assumption, `cdk deploy` and the smoke check are verified only structurally; (b) action SHAs are unverified and tags are used until the owner pins them; (c) `cloudformation validate-template`/cfn-lint is not run in the sandbox unless the tool is available (the awsiac MCP validator may be used if reachable); (d) the Render service deletion and DNS cutover are owner actions.
- Docs ordering (row 19) is a reading check by the reviewer; a Jest test is optional.
