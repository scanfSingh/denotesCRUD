# denotes-api infrastructure (AWS CDK)

Dev-sized stack for the Java backend in `../backend`: VPC (2 AZs, one NAT gateway with a fixed Elastic IP), ECR repo `denotes-api`, ECS Fargate service (0.25 vCPU / 512 MiB, private subnets), public ALB (443 with your ACM certificate, 80 redirects to 443), two empty Secrets Manager secrets, a 30-day CloudWatch log group. The container image is built from `../backend` by CDK as an image asset. Not covered: WAF, autoscaling, EventBridge Scheduler for the two Vercel crons.

The stack is deployed by GitHub Actions (`.github/workflows/deploy-java-api.yml`): on every push to `main` that touches `backend/**`, `infra/**` or the workflow, and on manual dispatch. GitHub signs in to AWS through OIDC; no AWS keys are stored anywhere.

This directory has its own `node_modules` and is excluded from the Next.js build, Jest and tsc.

## Offline checks (no AWS credentials)

```bash
cd infra
npm ci
npm test
npx cdk synth -c certificateArn=arn:aws:acm:us-east-1:000000000000:certificate/dummy
```

`cdk synth` builds the Docker image asset, so it needs Docker. `npm test` does not.

## Owner runbook (one time, in order)

All AWS commands run in AWS CloudShell, in the region you will deploy to (for example `ap-south-1`). Set it once: `export AWS_REGION=ap-south-1`.

1. **ACM certificate.** Request a certificate for the API domain (for example `api.denotes.co.in`) in the same region as the stack and validate it by DNS. Note its ARN.
2. **CDK bootstrap.** `npx cdk bootstrap aws://$(aws sts get-caller-identity --query Account --output text)/$AWS_REGION`
3. **GitHub OIDC role.** Upload `infra/bootstrap/github-oidc-role.yaml` to CloudShell and run:
   `aws cloudformation deploy --stack-name denotes-api-github-oidc --template-file github-oidc-role.yaml --capabilities CAPABILITY_NAMED_IAM`
   If the account already has the `token.actions.githubusercontent.com` provider, add `--parameter-overrides CreateOidcProvider=false`. Read the role ARN from the stack output `RoleArn` (`aws cloudformation describe-stacks --stack-name denotes-api-github-oidc --query "Stacks[0].Outputs"`). The role trusts only this repo, on `main` and the `production` environment, and can only assume the CDK bootstrap roles.
4. **GitHub settings** (Settings > Environments > New environment `production`): add required reviewers and limit deployment branches to `main`. Then Settings > Secrets and variables > Actions > Variables, add repository variables `AWS_REGION`, `AWS_DEPLOY_ROLE_ARN` (step 3), `CERTIFICATE_ARN` (step 1) and `DOMAIN_NAME`. No GitHub secrets are needed.
5. **First deploy with no tasks.** Actions > Deploy Java API > Run workflow with `desiredCount` = `0`, and approve the `production` gate. This creates the stack without starting the service, since the secrets are still empty.
6. **Fill the secrets** (values never go in git; prefer `file://` from a protected file):
   `aws secretsmanager put-secret-value --secret-id denotes/api/mongodb-uri --secret-string file://<file>`
   `aws secretsmanager put-secret-value --secret-id denotes/api/java-api-secret --secret-string file://<file>` (>= 32 random bytes; never reuse `AUTH_SECRET`)
7. **Atlas.** Add the `NatEipAddress` stack output to the Atlas IP access list.
8. **Start the service.** Run the workflow again with `desiredCount` = `1`. The smoke check polls `/actuator/health/liveness` and the circuit breaker rolls back a failing deployment.
9. **DNS.** Create a CNAME from the API domain to the `AlbDnsName` output.
10. **Verify** `https://<domain>/actuator/health/readiness` returns `{"status":"UP"}`.
11. **Vercel.** Set `JAVA_API_URL`, `JAVA_API_SECRET` (same value as step 6) and then `JAVA_API_ENABLED=true` or individual area switches, and redeploy.
12. **Retire Render.** Delete the Render service in its dashboard once DNS points at AWS. `render.yaml` has been removed from the repo so Render no longer redeploys.

## Rollback

- Fastest: set the area switch (or `JAVA_API_ENABLED`) to anything but `true` on Vercel and redeploy. The Next.js app goes straight back to Mongo; no data migration is involved.
- Service: run the workflow with `desiredCount` = `0`, or deploy a previous commit.
- Secrets rotation: set the new value as `JAVA_API_SECRET` and keep the old one as `JAVA_API_SECRET_PREVIOUS` on the service until Vercel is updated (see `../backend/README.md`).

## Cost note

The NAT gateway is the main fixed cost besides the ALB. It is used so the task has one stable egress IP for the Atlas allowlist.
