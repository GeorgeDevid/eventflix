# AWS setup for Eventflix (EF-002)

Project Region **us-east-2**. Bucket **my-bucket-629690103049-us-east-2**. Everything here is config-as-code so the bucket can be rebuilt the same way.

**Applied 27 Nov 2026** through the AWS connector: public access block, ownership, SSE-S3 (already on), versioning, CORS, lifecycle and the tag `project=eventflix`. The IAM policy exists as `arn:aws:iam::629690103049:policy/EventflixAppS3Access` (v2, adds read access to `/eventflix/*` parameters) and is not attached to anything yet.

**CloudFront** (created 27 Nov 2026):

| Item             | Value                                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Distribution     | `E3VONTNIH8O4D8` → `d2k50t71ye9zxv.cloudfront.net`, price class 200 (includes India), HTTP/2+3                                                  |
| Origin access    | OAC `E10XL1X508VYLN`; bucket policy in `s3-bucket-policy.json` lets it read `derived/` and `avatars/` only                                      |
| Viewer access    | Signed URLs required (key group `aad672f6-81c8-4a0d-8b05-b2954d87f7b4`, public key `K3V72IE9C3NKF4`)                                            |
| Private key      | SSM SecureString `/eventflix/cloudfront/private-key`. Generated inside AWS by a one-time Lambda that was deleted afterwards; it never left AWS. |
| Other parameters | `/eventflix/cloudfront/domain`, `/key-pair-id`, `/distribution-id`                                                                              |

To rotate the key: generate a new pair, add the public key to the key group, deploy the app with the new key, then remove the old public key.

**Account plan:** AWS Free plan (USD 100 credits, until May 2027). AWS Elemental MediaConvert is **not available** on the new AWS experience, so video processing (EF-123) uses ffmpeg on Lambda (clips) and ECS Fargate (long videos) instead.

| File                          | What it sets                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `s3-public-access-block.json` | All four Block Public Access switches on                                                                                         |
| `s3-ownership.json`           | ACLs disabled; the bucket owner owns every object                                                                                |
| `s3-encryption.json`          | Default SSE-S3 encryption with a bucket key                                                                                      |
| `s3-versioning.json`          | Versioning on, so deleted originals can be recovered                                                                             |
| `s3-cors.json`                | Lets the browser PUT parts straight to S3 from localhost and Vercel; `ETag` exposed for multipart uploads                        |
| `s3-lifecycle.json`           | Abort stalled multipart uploads after 7 days; originals → Glacier Instant Retrieval after 90 days; deleted versions kept 30 days |
| `iam-app-policy.json`         | Least-privilege policy for the app: objects under `originals/`, `derived/`, `avatars/` only                                      |

## Apply

```bash
./scripts/setup-aws.sh              # once: AWS CLI + sign-in + Agent Toolkit
./infra/aws/apply-bucket-config.sh  # bucket hardening
```

## App credentials

Prefer no long-lived keys: give the Vercel project an IAM role it assumes through Vercel OIDC, with `iam-app-policy.json` attached. If you use keys instead, create them for a dedicated identity with only this policy and store them in Vercel environment variables, never in git.

## Tighten later

When the custom domain is chosen (EF-307), replace `https://*.vercel.app` in `s3-cors.json` with that domain and the project's own preview URL pattern. Presigned URLs are still required either way; CORS only controls which sites may use them from a browser.
