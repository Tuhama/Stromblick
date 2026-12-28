import { App, Tags, type AppProps, type Environment } from "aws-cdk-lib";
import { StromblickStack } from "./stromblick-stack";

/** Builds the CDK app. Separate from bin/, so tests can build it without the CDK CLI. */
export function createApp(env: Environment, props?: AppProps) {
  const app = new App(props);
  // On every resource that supports tags, so AWS costs can be grouped by project.
  Tags.of(app).add("project", "stromblick");
  const stack = new StromblickStack(app, "StromblickStack", {
    env,
    description: "Stromblick: live dashboard of the German electricity market",
  });
  return { app, stack };
}
