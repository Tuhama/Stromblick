# 0025. Host on AWS, defined with the AWS CDK, and keep the database on Neon

- Status: Accepted
- Date: 2026-12-28
- Issue: #104

## Context

Stromblick runs on Vercel (web) and Railway (API), with Postgres on Neon in Frankfurt. That works,
and nothing about it forces a move. We want Stromblick to run on a real-world production setup:
infrastructure as code, a separate workload account (ADR 0024), least-privilege deployments from CI
without stored keys, and the building blocks that production teams use, such as CloudFront, ECS, IAM
and CloudWatch. Vercel and Railway hide most of those parts.

The AWS resources (OIDC role, S3, CloudFront, ECS Fargate) come in several small steps, #105 to
#108. They should be reviewed, tested and repeatable like the rest of the code, from the first one.

## Decision

We host the web app and the API on AWS and define every AWS resource with the AWS CDK, in
TypeScript, in the workspace package `infra/`. The database stays on Neon.

- One stack, `StromblickStack`, fixed to eu-central-1.
- The account comes from the signed-in AWS profile and is never written in the repo. When
  `STROMBLICK_AWS_ACCOUNT` is set, the app refuses any other account.
- Every resource that supports tags gets `project=stromblick`, to group costs.
- CI runs `cdk synth` without AWS credentials. Nothing deploys from CI yet.

## Alternatives considered

- **Stay on Vercel and Railway**: less work, less to operate and probably cheaper, but the
  production setup we want to run ourselves stays hidden.
- **Terraform**: works with many providers and is widely used, but adds a second language and a state
  file we would have to store and lock. With one cloud, its main advantage does not count here.
- **The AWS console**: quick for a first try, but there is no review, no history and no way to
  rebuild it. Only the account setup itself is done by hand (`docs/aws-setup.md`).
- **Plain CloudFormation**: what the CDK generates anyway, but with far more to write and no types.
- **Move the database to RDS**: one provider less, but an instance that is billed around the clock
  against a 10 USD monthly budget, and a data migration at the same time as the hosting move. Neon
  is already in Frankfurt.

## Consequences

- Infrastructure uses the same language, linting, tests and review as the apps.
- The CDK is specific to AWS. Leaving AWS means writing the infrastructure again.
- `cdk bootstrap` has to run once by hand. By default it lets CloudFormation act as administrator
  in the project account, so access to the CDK roles has to stay narrow (#105).
- The API will reach Neon over the public internet with TLS (`sslmode=verify-full`, ADR 0019), and
  Neon stays a second provider to watch.
- `cdk synth` proves that the code produces a template, not that AWS accepts it. The first real
  deployment can still fail, for example on the region SCP.
- There is more to operate, and we expect higher hosting costs: a Fargate task is billed for as long
  as it runs. The budget alert (ADR 0024) warns, but does not stop spending.
- It is a production setup at the scale of a small project: one environment and one region, no
  staging account. Adding them later means another stack or account, not a new approach.
- Moving the database to AWS later is a new decision with its own record.
