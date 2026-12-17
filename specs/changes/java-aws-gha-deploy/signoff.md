# Signoff: java-aws-gha-deploy

Generated: 2026-12-17T12:49:24Z
Branch: feature/java-aws-gha-deploy

## Gates
| Gate | Result | Notes |
| ---- | ------ | ----- |
| 1 Tasks complete | ✅ | All tasks ticked |
| 2 Spec conformance | ✅ | Files match design.md Impacted Files; no stubs |
| 3 Acceptance criteria | ✅ | See below; covered by infra/test/github-workflow.test.ts, oidc-role-template.test.ts, api-stack.test.ts, app/__tests__/repo-exclusions.test.ts |
| 4 Safety & hygiene | ✅ | No keys/secrets, no ${{ }} in run: bodies, values passed via env:; no new app env vars |
| 5 Jest | ✅ | Root: 310 suites / 3638 tests pass; infra: 4 suites / 28 tests pass |
| 6 tsc and build | ✅ | tsc exit 0, npm run build ok; cdk synth with dummy cert ok |

## Security review
- Trust policy: StringEquals, aud=sts.amazonaws.com, sub exactly main ref and production environment for the repo parameter (AllowedPattern blocks wildcards).
- Role permissions: sts:AssumeRole on four CDK bootstrap role patterns, cloudformation:DescribeStacks on DenotesApiStack, ssm:GetParameter on the bootstrap version parameter. No admin, no wildcard action.
- Workflow: permissions id-token write and contents read only; concurrency group with cancel-in-progress false; deploy uses environment production; all actions pinned to 40-hex SHAs.
- Stack: ECR repo retained, imageTag override kept; image asset only replaces the task image source.
- desiredCount=0 flow and smoke-check skip logic (env.DESIRED_COUNT != '0') correct; runbook order (cert, bootstrap, role, GitHub vars, deploy 0, secrets, Atlas, deploy 1, DNS, verify, Vercel, retire Render) is correct.

## Acceptance Criteria
- [x] Triggers and path filters, permissions, jobs, environment, concurrency, OIDC, variables, cdk args, smoke check, pinning — `.github/workflows/deploy-java-api.yml`
- [x] OIDC template with conditional provider, restricted trust and least privilege — `infra/bootstrap/github-oidc-role.yaml`
- [x] Image built from backend asset, imageTag override kept — `infra/lib/api-stack.ts`
- [x] render.yaml and its test deleted; .vercelignore lists .github — `.vercelignore`, `app/__tests__/repo-exclusions.test.ts`
- [x] PORT fallback unchanged — `backend/src/main/resources/application.yml`
- [x] Ordered runbook and Render wording removed from the named docs — `infra/README.md`

## Known issues
- Not verifiable here: real OIDC assumption, cdk deploy, Docker asset build, smoke check, and Gradle build in CI (structural tests only).
- Minor: `backend/src/main/resources/application.yml:1` comment still says "Render dashboard env vars" (comment only).
- infra/README says cdk synth needs Docker; it succeeded here without it.
- Push-triggered runs always deploy with desiredCount=1.
