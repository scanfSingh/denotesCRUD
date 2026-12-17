# Tasks: java-aws-gha-deploy

## Implementation Checklist
- [ ] `infra/lib/api-stack.ts`: use `ecs.ContainerImage.fromAsset(<abs path to ../backend>)` (platform linux/amd64) when `imageTag` is unset; keep the ECR repo and the `imageTag` override via `fromEcrRepository`.
- [ ] `infra/test/api-stack.test.ts`: update/add assertions for the asset image and the `imageTag` override; keep all other assertions green.
- [ ] `infra/bootstrap/github-oidc-role.yaml`: parameters, conditional OIDC provider, `denotes-api-github-deploy` role, trust policy, inline least-privilege policy, `RoleArn` output.
- [ ] `infra/test/oidc-role-template.test.ts`: parse the template (CloudFormation tags handled), assert trust restricted to this repo, `main`, `production`, `aud`, no wildcard, no admin policy, no `Action: "*"`.
- [ ] `.github/workflows/deploy-java-api.yml`: workflow per design.md.
- [ ] `infra/test/github-workflow.test.ts`: workflow assertions per test.md.
- [ ] `render.yaml`: delete.
- [ ] `app/__tests__/render-blueprint.test.ts`: delete.
- [ ] `.vercelignore`: remove `render.yaml`, add `.github`.
- [ ] `app/__tests__/repo-exclusions.test.ts`: swap the `render.yaml` test for `.github` listed and `render.yaml` not listed.
- [ ] `infra/README.md`: rewrite as the ordered owner runbook (remove the "Not the current deploy target" banner).
- [ ] `backend/README.md`: replace "Deploy on Render" with a short AWS section pointing to `infra/README.md`; fix the `PORT` row and the rotation note.
- [ ] `QUICK_START.md`, `FEATURE_FLAGS.md`, `.claude/skills/denotes-project/SKILL.md`: replace Render wording.
- [ ] Add the owner task (see Notes) to `infra/README.md` under "Pin third-party actions".
- [ ] Run `npm test`, `npx tsc --noEmit`, `npm run build` (root), `npm test` and `npx cdk synth -c certificateArn=arn:aws:acm:us-east-1:000000000000:certificate/dummy` in `infra/`. `cdk synth` with an asset needs Docker only at deploy/asset publish; if synth tries to build, note it (Docker is absent in the sandbox) and rely on Jest's `Template` which does not build assets.

## Notes
- Order: stack change and tests, then bootstrap template and tests, then workflow and tests, then Render removal, then docs.
- Do not invent action SHAs. Use version tags with the `TODO(owner)` comment. Do not add `js-yaml` to dependencies; if `require("js-yaml")` (present transitively at the repo root) is not resolvable from `infra/`, parse with a minimal line-based reader as `render-blueprint.test.ts` did. CloudFormation `!Sub`/`!Ref` short tags break plain YAML parsers: write the template with long-form `Fn::Sub`/`Ref` mappings instead, so any parser reads it.
- Workflow values must be passed to shell via `env:`, never `${{ }}` inside `run:` (script injection).
- Owner task: pin every action to a full commit SHA (for example run `npx pinact run` locally, or resolve each tag with `gh api repos/<owner>/<repo>/git/ref/tags/<tag>`), keep the `# vX.Y.Z` comment, then the SHA-pin test assertion flips from "tag allowed with TODO" to "SHA only" (the test must accept both until then).
