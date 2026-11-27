import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

/** Read lazily so builds don't need runtime secrets. */
export const env = {
  get awsRegion() {
    // AWS_REGION is reserved on Vercel, so the bucket region has its own name.
    return process.env.S3_REGION ?? "us-east-2";
  },
  get bucket() {
    return required("S3_BUCKET");
  },
  get cloudfrontDomain() {
    return required("CLOUDFRONT_DOMAIN");
  },
  get cloudfrontKeyPairId() {
    return required("CLOUDFRONT_KEY_PAIR_ID");
  },
  /** Optional: if unset, the key is read from SSM Parameter Store. */
  get cloudfrontPrivateKey() {
    return process.env.CLOUDFRONT_PRIVATE_KEY?.replace(/\\n/g, "\n");
  },
  get cloudfrontPrivateKeyParam() {
    return process.env.CLOUDFRONT_PRIVATE_KEY_PARAM ?? "/eventflix/cloudfront/private-key";
  },
};
