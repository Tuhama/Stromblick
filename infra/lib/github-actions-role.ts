import { Duration } from "aws-cdk-lib";
import { OidcProviderNative, Role, WebIdentityPrincipal } from "aws-cdk-lib/aws-iam";
import { Construct } from "constructs";

const ISSUER = "token.actions.githubusercontent.com";
/** Whom GitHub's token is meant for. aws-actions/configure-aws-credentials asks for this value. */
const AUDIENCE = "sts.amazonaws.com";

/**
 * The only identity that may use the role: a workflow of this repository, running on main.
 *
 * The numbers are GitHub's permanent IDs of the owner and the repository. GitHub adds them for
 * repositories created after 15 July 2026, so a new owner of an old name gets another identity. To
 * see the prefix: gh api repos/Tuhama/Stromblick/actions/oidc/customization/sub
 *
 * A job with an `environment:` gets another subject (`…:environment:<name>`) and is refused.
 */
const SUBJECT = "repo:Tuhama@7550042/Stromblick@1443462011:ref:refs/heads/main";

/**
 * Lets GitHub Actions act in AWS without stored keys: GitHub signs a token that says which
 * repository and branch a workflow runs on, and AWS swaps it for credentials that last an hour.
 */
export class GitHubActionsRole extends Construct {
  readonly role: Role;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    const provider = new OidcProviderNative(this, "Provider", {
      url: `https://${ISSUER}`,
      clientIds: [AUDIENCE],
    });

    // No permissions here on purpose. The stack adds what each deployment needs, such as
    // WebHosting.allowDeploymentsBy.
    this.role = new Role(this, "Role", {
      roleName: "StromblickGitHubActions",
      description: "GitHub Actions on the main branch of Tuhama/Stromblick",
      maxSessionDuration: Duration.hours(1),
      // StringEquals, never StringLike: a wildcard would let in other branches or pull requests.
      assumedBy: new WebIdentityPrincipal(provider.oidcProviderArn, {
        StringEquals: { [`${ISSUER}:aud`]: AUDIENCE, [`${ISSUER}:sub`]: SUBJECT },
      }),
    });
  }
}
