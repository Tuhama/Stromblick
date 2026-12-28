# 0024. Run Stromblick in an AWS Organization, in a workload account in Frankfurt

- Status: Accepted
- Date: 2026-12-28
- Issue: #103

## Context

Stromblick moves from Vercel and Railway to AWS (#103 to #109). The AWS account was created with
AWS's new sign-up, which gives a simplified account: owned by an AWS Builder ID with no root user,
a region fixed by the contact address (eu-north-1 for Germany), no other regions, guardrails
managed by AWS, and a free plan with credits and a spend limit.

The plan needs Frankfurt for latency and to keep data in Germany, a CloudFront distribution
whose global parts live in us-east-1, IAM roles for GitHub OIDC, and full control of the
guardrails. The project is also meant to show a setup that matches how companies run AWS.

## Decision

We upgraded to the paid plan and activated advanced features. Stromblick runs in an AWS
Organization: the management account only holds billing, the budget and the SCPs; all workloads
go in the project (member) account, in eu-central-1, allowed by adding it to the region SCP.
People sign in with the AWS Builder ID and MFA; the root user is for emergencies only.

## Alternatives considered

- **Stay on the new sign-up as it is**: free credits and a hard spend limit, but no Frankfurt,
  no multi-region features and AWS-managed guardrails, which block the CloudFront and OIDC plans.
- **A new account through the classic sign-up**: a standard account from the start, but a second
  email and a new payment check, and the existing credits are lost.

## Consequences

- Both the upgrade and the activation are permanent.
- There is no spend limit any more. A 10 USD monthly budget with actual and forecasted alerts
  replaces it; it only alerts and does not stop spending.
- The project account has no root user and cannot leave the Organization. If an account with its
  own root email is ever needed, create a member account through Organizations.
- Adding a region means editing the `RegionFloor` statement of the region SCP.
- A custom domain on CloudFront later needs a certificate in us-east-1, where the SCP allows ACM
  but not CloudFormation. That needs another SCP change or a certificate made outside CDK.
