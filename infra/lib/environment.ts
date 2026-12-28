import type { Environment } from "aws-cdk-lib";

/** Frankfurt, see docs/adr/0024. The Organization's region policy allows it for this account. */
export const REGION = "eu-central-1";

interface EnvironmentVariables {
  /** Set by the CDK CLI from the signed-in AWS profile. Unset without credentials, as in CI. */
  CDK_DEFAULT_ACCOUNT?: string | undefined;
  /** Optional: the only account this app may target. Set it in your shell, never in the repo. */
  STROMBLICK_AWS_ACCOUNT?: string | undefined;
}

/**
 * Where the stacks go: always Frankfurt, in the account of whoever is signed in. Throws when
 * STROMBLICK_AWS_ACCOUNT names another account, so a wrong profile stops before AWS is changed.
 */
export function resolveEnvironment(variables: EnvironmentVariables): Environment {
  // An empty variable counts as unset.
  const account = variables.CDK_DEFAULT_ACCOUNT || undefined;
  const expected = variables.STROMBLICK_AWS_ACCOUNT || undefined;

  if (account !== undefined && expected !== undefined && account !== expected) {
    throw new Error(
      "The signed-in AWS account is not the one in STROMBLICK_AWS_ACCOUNT. Check --profile.",
    );
  }
  return account === undefined ? { region: REGION } : { account, region: REGION };
}
