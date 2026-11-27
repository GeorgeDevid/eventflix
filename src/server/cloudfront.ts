import "server-only";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { signObjectUrl, signPrefixQuery, type SignerConfig } from "@/lib/cloudfront-sign";
import { awsCredentials } from "./aws-credentials";
import { env } from "./env";

let cached: Promise<SignerConfig> | undefined;

async function loadPrivateKey(): Promise<string> {
  const fromEnv = env.cloudfrontPrivateKey;
  if (fromEnv) return fromEnv;
  const ssm = new SSMClient({ region: env.awsRegion, credentials: awsCredentials() });
  const res = await ssm.send(
    new GetParameterCommand({ Name: env.cloudfrontPrivateKeyParam, WithDecryption: true }),
  );
  const value = res.Parameter?.Value;
  if (!value) throw new Error("CloudFront private key not found in SSM");
  return value;
}

function signer(): Promise<SignerConfig> {
  cached ??= loadPrivateKey()
    .then((privateKey) => ({ domain: env.cloudfrontDomain, keyPairId: env.cloudfrontKeyPairId, privateKey }))
    .catch((err) => {
      cached = undefined;
      throw err;
    });
  return cached;
}

/** Callers must run canView() first. */
export async function mediaUrl(key: string) {
  return signObjectUrl(await signer(), key);
}

export async function hlsAccessQuery(hlsPrefix: string, ttlSeconds?: number) {
  return signPrefixQuery(await signer(), hlsPrefix, Date.now(), ttlSeconds);
}

export function cloudfrontObjectBase() {
  return `https://${process.env.CLOUDFRONT_DOMAIN}/`;
}

export function cloudfrontConfigured() {
  return Boolean(process.env.CLOUDFRONT_DOMAIN && process.env.CLOUDFRONT_KEY_PAIR_ID);
}
