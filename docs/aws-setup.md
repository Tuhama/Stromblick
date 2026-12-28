# AWS account setup

How the AWS account for Stromblick is set up, and why. It holds no account IDs, email addresses
or secrets. Issue: #103. Decision: [ADR 0024](adr/0024-aws-organization-with-a-workload-account-in-frankfurt.md).

## Shape of the account

The account was created with AWS's new sign-up ("Sign up for AWS (new)"), then upgraded to the
paid plan and switched to **advanced features**. The result is an AWS Organization:

| Account                         | Owner / sign-in                | Used for                                         |
| ------------------------------- | ------------------------------ | ------------------------------------------------ |
| Management account              | Root user (break-glass only)   | Billing, budgets, Organizations, SCPs. No apps.  |
| Project account ("New Project") | AWS Builder ID, no root user   | All Stromblick workloads (CDK stacks from #104). |
| Identity Delegated Admin        | AWS Builder ID, created by AWS | Runs IAM Identity Center. Leave it alone.        |

Daily work happens through the AWS Builder ID at <https://settings.aws.com>, never as root.

## Steps, in order

1. **MFA on the Builder ID.** settings.aws.com > Manage security and sign-in > Security >
   Register device. A passkey (Windows Hello) plus an authenticator app as backup. Losing every
   MFA device means the Builder ID cannot be recovered.
2. **Upgrade to the paid plan.** settings.aws.com > Billing > Upgrade. Required for step 3.
   Cannot be undone. Remaining credits still apply.
3. **Activate advanced features.** settings.aws.com > Projects > Actions > Explore advanced
   features. Team name `Stromblick-Team`. The management account email is a plus-alias of the
   owner's mailbox (`…+aws-root@…`), so it is unique to AWS but lands in an inbox with 2FA.
   Cannot be undone. This removes the spend limit, so the budget in step 5 is the safety net.
4. **Root user of the management account.** Console > Sign in using root user email > Forgot
   your password? sets the first password. Then Security credentials > Assign MFA device: a
   passkey, plus an authenticator app as backup. No access keys. A second MFA device can only be
   added from a session that signed in with MFA, so sign out and in again after the first one.
5. **Budget.** In the management account (Settings > Management accounts > Centrally manage your
   organization): Billing and Cost Management > Budgets > Create budget > Customize > Cost budget.
   `monthly-10-usd`: monthly, fixed, 10 USD, all services. Email alerts at 80 % actual, 100 %
   actual and 100 % forecasted. With consolidated billing it covers every account.
6. **Region.** In the management account: Organizations > Policies > Service control policies >
   `AdvancedModeRegionRestrictionSecurityControlPolicy` > Edit. In the `RegionFloor` statement,
   `eu-central-1` was added to the `aws:RequestedRegion` list. Nothing else changed.

## Region

Stromblick runs in **eu-central-1 (Frankfurt)**. The new sign-up assigned eu-north-1 (Stockholm)
from the German address; that region stays allowed but holds nothing.

The region SCP works in two layers:

- `RegionFloor` denies every action outside the listed regions (`unspecified`, `us-east-1`,
  `us-west-2`, the assigned region, and now `eu-central-1`).
- `UsEast1Partitional` and `UsWest2Partitional` then deny everything in those two regions except
  global services, for example IAM, STS, CloudFront and ACM in us-east-1.

CloudFormation is not among the actions allowed in us-east-1. That only matters for a custom
domain on CloudFront, whose certificate has to live in us-east-1. Stromblick has no custom
domain yet, so the CloudFront default domain is used (#106).

SCPs never apply to the management account, which is one more reason it runs no workloads.

## Access for tools

- **People:** AWS Builder ID with MFA, short-lived console and CLI sessions (`aws login`).
- **CDK from the owner's PC (#104):** the AWS CLI with `aws login`, temporary credentials only.
- **GitHub Actions (#105, #108):** an IAM role assumed through GitHub's OIDC provider. No access
  keys are stored in GitHub.
- No long-lived access keys for root, ever.

## Checks

- Billing > Budgets shows `monthly-10-usd` with three alerts.
- Root user: Security credentials lists two MFA devices and no access keys.
- In the project account, switching the console to Frankfurt and opening a service works without
  an "explicit deny in a service control policy" error.
