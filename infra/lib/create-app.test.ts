import { Bucket } from "aws-cdk-lib/aws-s3";
import { Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import cdkJson from "../cdk.json";
import { createApp } from "./create-app";
import { resolveEnvironment } from "./environment";

// The CDK CLI passes these feature flags to the app; tests have to do it themselves.
const build = () => createApp(resolveEnvironment({}), { context: cdkJson.context });

describe("createApp", () => {
  it("has one stack, in Frankfurt", () => {
    const { app } = build();
    const stacks = app.synth().stacks;
    expect(stacks.map((stack) => stack.stackName)).toEqual(["StromblickStack"]);
    expect(stacks[0]?.environment.region).toBe("eu-central-1");
  });

  it("prints the role that GitHub Actions uses", () => {
    const { stack } = build();
    Template.fromStack(stack).hasOutput("GitHubActionsRoleArn", {});
  });

  it("prints what an upload of the web app needs, and its address", () => {
    const template = Template.fromStack(build().stack);
    template.hasOutput("WebBucketName", {});
    template.hasOutput("WebDistributionId", {});
    template.hasOutput("WebDistributionDomainName", {});
  });

  it("lets GitHub Actions upload the web app and clear its cache, and nothing else", () => {
    const template = Template.fromStack(build().stack);
    const idOf = (type: string) => Object.keys(template.findResources(type))[0];
    const policies = Object.values(template.findResources("AWS::IAM::Policy"));
    expect(policies).toHaveLength(1);
    expect(policies[0]).toMatchObject({
      Properties: {
        Roles: [{ Ref: idOf("AWS::IAM::Role") }],
        PolicyDocument: {
          // toMatchObject compares the length of arrays too, so a third statement fails.
          Statement: [
            {
              Effect: "Allow",
              Action: "s3:PutObject",
              Resource: {
                "Fn::Join": ["", [{ "Fn::GetAtt": [idOf("AWS::S3::Bucket"), "Arn"] }, "/*"]],
              },
            },
            {
              Effect: "Allow",
              Action: "cloudfront:CreateInvalidation",
              Resource: {
                "Fn::Join": [
                  "",
                  expect.arrayContaining([
                    { Ref: idOf("AWS::CloudFront::Distribution") },
                  ]) as unknown,
                ],
              },
            },
          ],
        },
      },
    });
  });

  it("tags what is added to the stack with the project", () => {
    const { stack } = build();
    new Bucket(stack, "Example");
    Template.fromStack(stack).hasResourceProperties("AWS::S3::Bucket", {
      Tags: [{ Key: "project", Value: "stromblick" }],
    });
  });
});
