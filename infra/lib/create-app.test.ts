import { Bucket } from "aws-cdk-lib/aws-s3";
import { Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import cdkJson from "../cdk.json";
import { createApp } from "./create-app";
import { resolveEnvironment } from "./environment";

// What the CDK CLI passes to the app: the feature flags, and the metadata resource. Without that
// resource the stack is empty, and CDK's own validation refuses an empty stack.
const build = () =>
  createApp(resolveEnvironment({}), { context: cdkJson.context, analyticsReporting: true });

describe("createApp", () => {
  it("has one stack, in Frankfurt", () => {
    const { app } = build();
    const stacks = app.synth().stacks;
    expect(stacks.map((stack) => stack.stackName)).toEqual(["StromblickStack"]);
    expect(stacks[0]?.environment.region).toBe("eu-central-1");
  });

  it("creates nothing yet, apart from CDK's own metadata", () => {
    const { stack } = build();
    expect(Template.fromStack(stack).toJSON()).toHaveProperty("Resources", {
      CDKMetadata: expect.objectContaining({ Type: "AWS::CDK::Metadata" }) as unknown,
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
