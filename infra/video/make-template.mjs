#!/usr/bin/env node
// Builds infra/video/cloudformation.json from transcode.sh, so CodeBuild runs exactly the script tested locally.
// Usage: node infra/video/make-template.mjs   (then deploy with infra/video/README.md)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const script = readFileSync(join(here, "transcode.sh"));
const B64 = script.toString("base64");

const buildspec = `version: 0.2
env:
  shell: bash
phases:
  install:
    commands:
      - apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg > /dev/null
      - ffmpeg -version | head -1
  build:
    commands:
      - echo "${B64}" | base64 -d > /tmp/transcode.sh
      - test -n "$SRC_KEY" && [[ "$DEST_PREFIX" =~ ^derived/[A-Za-z0-9_-]+/$ ]]
      - aws s3 cp "s3://$BUCKET/$SRC_KEY" /tmp/in --only-show-errors
      - bash /tmp/transcode.sh /tmp/in /tmp/out
      - aws s3 cp /tmp/out/hls "s3://$BUCKET/\${DEST_PREFIX}hls/" --recursive --exclude "*" --include "*.ts" --content-type video/mp2t --cache-control "private, max-age=31536000, immutable" --only-show-errors
      - aws s3 cp /tmp/out/hls "s3://$BUCKET/\${DEST_PREFIX}hls/" --recursive --exclude "*" --include "*.m3u8" --content-type application/vnd.apple.mpegurl --only-show-errors
      - aws s3 cp /tmp/out/poster.jpg "s3://$BUCKET/\${DEST_PREFIX}poster.jpg" --content-type image/jpeg --only-show-errors
      - aws s3 cp /tmp/out/meta.json "s3://$BUCKET/\${DEST_PREFIX}meta.json" --content-type application/json --only-show-errors
`;

const template = {
  AWSTemplateFormatVersion: "2010-09-09",
  Description: "Eventflix EF-123: video transcoding on CodeBuild (poster + HLS)",
  Parameters: {
    Bucket: { Type: "String", Default: "my-bucket-629690103049-us-east-2" },
  },
  Resources: {
    Logs: {
      Type: "AWS::Logs::LogGroup",
      Properties: { LogGroupName: "/aws/codebuild/eventflix-video", RetentionInDays: 14 },
    },
    Role: {
      Type: "AWS::IAM::Role",
      Properties: {
        AssumeRolePolicyDocument: {
          Version: "2012-10-17",
          Statement: [
            { Effect: "Allow", Principal: { Service: "codebuild.amazonaws.com" }, Action: "sts:AssumeRole" },
          ],
        },
        Policies: [
          {
            PolicyName: "eventflix-video",
            PolicyDocument: {
              Version: "2012-10-17",
              Statement: [
                {
                  Sid: "ReadOriginals",
                  Effect: "Allow",
                  Action: "s3:GetObject",
                  Resource: { "Fn::Sub": "arn:aws:s3:::${Bucket}/originals/*" },
                },
                {
                  Sid: "WriteDerived",
                  Effect: "Allow",
                  Action: "s3:PutObject",
                  Resource: { "Fn::Sub": "arn:aws:s3:::${Bucket}/derived/*" },
                },
                {
                  Sid: "Logs",
                  Effect: "Allow",
                  Action: ["logs:CreateLogStream", "logs:PutLogEvents"],
                  Resource: {
                    "Fn::Sub":
                      "arn:aws:logs:${AWS::Region}:${AWS::AccountId}:log-group:/aws/codebuild/eventflix-video:*",
                  },
                },
              ],
            },
          },
        ],
        Tags: [{ Key: "project", Value: "eventflix" }],
      },
    },
    Project: {
      Type: "AWS::CodeBuild::Project",
      DependsOn: "Logs",
      Properties: {
        Name: "eventflix-video",
        Description: "Transcodes one uploaded video per build (EF-123)",
        ServiceRole: { "Fn::GetAtt": ["Role", "Arn"] },
        Source: { Type: "NO_SOURCE", BuildSpec: buildspec },
        Artifacts: { Type: "NO_ARTIFACTS" },
        Environment: {
          Type: "LINUX_CONTAINER",
          Image: "aws/codebuild/standard:8.0",
          ComputeType: "BUILD_GENERAL1_MEDIUM",
          EnvironmentVariables: [{ Name: "BUCKET", Value: { Ref: "Bucket" } }],
        },
        TimeoutInMinutes: 480,
        QueuedTimeoutInMinutes: 480,
        ConcurrentBuildLimit: 3,
        LogsConfig: { CloudWatchLogs: { Status: "ENABLED", GroupName: "/aws/codebuild/eventflix-video" } },
        Tags: [{ Key: "project", Value: "eventflix" }],
      },
    },
  },
  Outputs: {
    ProjectName: { Value: { Ref: "Project" } },
    ProjectArn: { Value: { "Fn::GetAtt": ["Project", "Arn"] } },
  },
};

writeFileSync(join(here, "cloudformation.json"), JSON.stringify(template, null, 2) + "\n");
console.log(`wrote cloudformation.json (buildspec ${buildspec.length} chars)`);
