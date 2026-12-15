#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { ApiStack } from "../lib/api-stack";

const app = new cdk.App();

const certificateArn = app.node.tryGetContext("certificateArn");
if (!certificateArn || typeof certificateArn !== "string") {
  throw new Error("Missing required context: -c certificateArn=<ACM certificate ARN>");
}
const desired = app.node.tryGetContext("desiredCount");

new ApiStack(app, "DenotesApiStack", {
  certificateArn,
  domainName: app.node.tryGetContext("domainName"),
  desiredCount: desired === undefined ? undefined : Number(desired),
  imageTag: app.node.tryGetContext("imageTag"),
  // No hard-coded account; undefined (no credentials) keeps synth lookup-free.
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION },
});
