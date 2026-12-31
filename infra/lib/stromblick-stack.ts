import { CfnOutput, Stack, type StackProps } from "aws-cdk-lib";
import type { Construct } from "constructs";
import { GitHubActionsRole } from "./github-actions-role";

/** Everything Stromblick runs on AWS. #106 to #108 add the web app and the API. */
export class StromblickStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const github = new GitHubActionsRole(this, "GitHubActions");
    new CfnOutput(this, "GitHubActionsRoleArn", {
      value: github.role.roleArn,
      description: "The value of the repository secret AWS_ROLE_ARN on GitHub",
    });
  }
}
