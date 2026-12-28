// The CDK CLI runs this file (see cdk.json).
import { createApp } from "../lib/create-app";
import { resolveEnvironment } from "../lib/environment";

createApp(resolveEnvironment(process.env));
