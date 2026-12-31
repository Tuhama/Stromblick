import { CfnOutput, Stack, type StackProps } from "aws-cdk-lib";
import type { Construct } from "constructs";
import { GitHubActionsRole } from "./github-actions-role";
import { WebHosting } from "./web-hosting";

/** Everything Stromblick runs on AWS. #107 and #108 add the API. */
export class StromblickStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const github = new GitHubActionsRole(this, "GitHubActions");
    new CfnOutput(this, "GitHubActionsRoleArn", {
      value: github.role.roleArn,
      description: "The value of the repository secret AWS_ROLE_ARN on GitHub",
    });

    // The deploy job needs the first two; the third is the site's address.
    const web = new WebHosting(this, "Web");
    new CfnOutput(this, "WebBucketName", {
      value: web.bucket.bucketName,
      description: "Where the built web app goes",
    });
    new CfnOutput(this, "WebDistributionId", {
      value: web.distribution.distributionId,
      description: "The CloudFront distribution, to clear its cache after an upload",
    });
    new CfnOutput(this, "WebDistributionDomainName", {
      value: web.distribution.distributionDomainName,
      description: "The address of the web app on CloudFront",
    });
  }
}
