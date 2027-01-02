import { App, Stack } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { GitHubActionsRole } from "./github-actions-role";

function template() {
  const stack = new Stack(new App(), "Test");
  new GitHubActionsRole(stack, "GitHubActions");
  return Template.fromStack(stack);
}

describe("GitHubActionsRole", () => {
  it("trusts tokens that GitHub signed for AWS", () => {
    template().hasResourceProperties("AWS::IAM::OIDCProvider", {
      Url: "https://token.actions.githubusercontent.com",
      ClientIdList: ["sts.amazonaws.com"],
    });
  });

  it("lets in this repository's main branch and nothing else", () => {
    // objectEquals: an extra statement, or a condition with a wildcard, fails the test.
    template().hasResourceProperties("AWS::IAM::Role", {
      AssumeRolePolicyDocument: Match.objectEquals({
        Version: "2012-10-17",
        Statement: [
          {
            Effect: "Allow",
            Action: "sts:AssumeRoleWithWebIdentity",
            Principal: { Federated: Match.anyValue() },
            Condition: {
              StringEquals: {
                "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
                "token.actions.githubusercontent.com:sub":
                  "repo:Tuhama@7550042/Stromblick@1443462011:ref:refs/heads/main",
              },
            },
          },
        ],
      }),
      MaxSessionDuration: 3600,
    });
  });

  it("brings no permissions of its own", () => {
    const result = template();
    result.hasResourceProperties("AWS::IAM::Role", {
      ManagedPolicyArns: Match.absent(),
      Policies: Match.absent(),
    });
    expect(result.findResources("AWS::IAM::Policy")).toEqual({});
    expect(result.findResources("AWS::IAM::ManagedPolicy")).toEqual({});
  });
});
