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

  it("tags what is added to the stack with the project", () => {
    const { stack } = build();
    new Bucket(stack, "Example");
    Template.fromStack(stack).hasResourceProperties("AWS::S3::Bucket", {
      Tags: [{ Key: "project", Value: "stromblick" }],
    });
  });
});
