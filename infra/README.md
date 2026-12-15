> **Not the current deploy target.** The Java backend currently deploys on Render (see `../render.yaml` and `../backend/README.md`). This AWS stack is kept as a later option.

# denotes-api infrastructure (AWS CDK)

Dev-sized stack for the Java backend in `../backend`: VPC (2 AZs, one NAT gateway with a fixed Elastic IP), ECR repo `denotes-api`, ECS Fargate service (0.25 vCPU / 512 MiB, private subnets), public ALB (443 with your ACM certificate, 80 redirects to 443), two empty Secrets Manager secrets, a 30-day CloudWatch log group. Not covered: WAF, autoscaling, CI/CD, EventBridge Scheduler for the two Vercel crons.

This directory has its own `node_modules` and is excluded from the Next.js build, Jest and tsc.

## Offline checks (no AWS credentials)

```bash
cd infra
npm ci
npm test
npx cdk synth -c certificateArn=arn:aws:acm:us-east-1:000000000000:certificate/dummy
```

## Deploy (manual, by the owner)

Context: `certificateArn` (required, an ACM certificate in the stack's region for the API domain), `domainName` (default `api.denotes.co.in`, output only), `desiredCount`, `imageTag` (default `latest`). Account and region come from your AWS CLI credentials; nothing is hard-coded.

1. First deploy with no running tasks, since the image does not exist yet:
   `npx cdk deploy -c certificateArn=<arn> -c desiredCount=0`
2. Populate the secrets (values never go in git, shell history is your responsibility; prefer `--secret-string file://...` from a protected file):
   `aws secretsmanager put-secret-value --secret-id denotes/api/mongodb-uri --secret-string file://<file>`
   `aws secretsmanager put-secret-value --secret-id denotes/api/java-api-secret --secret-string file://<file>` (>= 32 random bytes; never reuse `AUTH_SECRET`)
3. Build and push the image (repo URI is in the `RepositoryUri` output):
   `docker build -t denotes-api ../backend`, tag, `aws ecr get-login-password | docker login ...`, push.
4. Atlas: add the `NatEipAddress` output to the Atlas IP access list.
5. Start the service: `npx cdk deploy -c certificateArn=<arn> -c desiredCount=1`. The circuit breaker rolls back a failing deployment.
6. DNS: create a CNAME from the API domain to the `AlbDnsName` output.
7. Verify `https://<domain>/actuator/health/readiness` returns `{"status":"UP"}`.
8. On Vercel set `JAVA_API_URL`, `JAVA_API_SECRET` (same value as step 2) and finally `JAVA_API_TOPICS=true`, then redeploy.

## Rollback

- Fastest: set `JAVA_API_TOPICS` to anything but `true` on Vercel and redeploy. The Next.js app goes straight back to Mongo; no data migration is involved.
- Service: `npx cdk deploy -c ... -c desiredCount=0`, or redeploy a previous `imageTag`.
- Secrets rotation: set the new value as `JAVA_API_SECRET` and keep the old one as `JAVA_API_SECRET_PREVIOUS` on the service until Vercel is updated (see `../backend/README.md`).

## Cost note

The NAT gateway is the main fixed cost besides the ALB. It is used so the task has one stable egress IP for the Atlas allowlist.
