#!/usr/bin/env bash
# EF-002: harden the Eventflix bucket. Safe to re-run; each call replaces that one setting.
# Usage: ./infra/aws/apply-bucket-config.sh [profile]
set -euo pipefail
cd "$(dirname "$0")"

PROFILE="${1:-eventflix}"
REGION="us-east-2"
BUCKET="my-bucket-629690103049-us-east-2"
AWS=(aws --profile "$PROFILE" --region "$REGION")

echo "==> Bucket $BUCKET in $REGION (profile $PROFILE)"
"${AWS[@]}" s3api head-bucket --bucket "$BUCKET"

"${AWS[@]}" s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration file://s3-public-access-block.json
echo "✓ public access blocked"
"${AWS[@]}" s3api put-bucket-ownership-controls --bucket "$BUCKET" --ownership-controls file://s3-ownership.json
echo "✓ ACLs disabled (bucket owner enforced)"
"${AWS[@]}" s3api put-bucket-encryption --bucket "$BUCKET" --server-side-encryption-configuration file://s3-encryption.json
echo "✓ default encryption SSE-S3"
"${AWS[@]}" s3api put-bucket-versioning --bucket "$BUCKET" --versioning-configuration file://s3-versioning.json
echo "✓ versioning on"
"${AWS[@]}" s3api put-bucket-cors --bucket "$BUCKET" --cors-configuration file://s3-cors.json
echo "✓ CORS for browser uploads"
"${AWS[@]}" s3api put-bucket-policy --bucket "$BUCKET" --policy file://s3-bucket-policy.json
echo "✓ bucket policy: CloudFront reads derived/ + avatars/, HTTPS only"
"${AWS[@]}" s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --lifecycle-configuration file://s3-lifecycle.json
echo "✓ lifecycle: abort stalled uploads 7d, originals → Glacier IR at 90d, old versions expire 30d"

echo "Done. Next: create the app policy from iam-app-policy.json (see README.md)."
