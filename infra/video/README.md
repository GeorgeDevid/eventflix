# Video processing (EF-123)

Each uploaded video starts one AWS CodeBuild build (`eventflix-video`, us-east-2). The build installs ffmpeg,
downloads the original, runs `transcode.sh` and writes:

```
derived/{mediaId}/poster.jpg
derived/{mediaId}/hls/master.m3u8, hls/0/… (720p), hls/1/… (480p)
derived/{mediaId}/meta.json        ← written last; the app marks the video READY when it appears
```

Why CodeBuild: AWS Elemental MediaConvert isn't available on the new AWS experience, CodeBuild is, it runs
ffmpeg for up to 8 hours per video with no container image to maintain, and you pay only while a video is processing
(about USD 0.01 per build-minute on the medium machine).

| Item    | Value                                                                             |
| ------- | --------------------------------------------------------------------------------- |
| Stack   | `eventflix-video` (CloudFormation)                                                |
| Project | `eventflix-video`, Ubuntu 24.04 image, medium compute, 8 h timeout, max 3 at once |
| Role    | reads `originals/*`, writes `derived/*`, writes its own logs — nothing else       |
| Logs    | CloudWatch `/aws/codebuild/eventflix-video`, kept 14 days                         |

## Change the script

1. Edit `transcode.sh` and test it locally: `bash infra/video/transcode.sh input.mp4 /tmp/out`
2. `node infra/video/make-template.mjs` regenerates `cloudformation.json` with the script embedded.
3. Update the stack: `aws cloudformation update-stack --stack-name eventflix-video --template-body file://infra/video/cloudformation.json --capabilities CAPABILITY_IAM --profile eventflix --region us-east-2`

## Local development

Set `VIDEO_TRANSCODER=local` (needs ffmpeg installed) and leave `VIDEO_CODEBUILD_PROJECT` empty.
