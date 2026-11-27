import { getSignedUrl } from "@aws-sdk/cloudfront-signer";

/** Media links expire after 10 minutes (EF-132). */
export const MEDIA_URL_TTL_SECONDS = 10 * 60;

export type SignerConfig = { domain: string; keyPairId: string; privateKey: string };

function encodeKey(key: string) {
  return key.split("/").map(encodeURIComponent).join("/");
}

/** Signed URL for one object, e.g. a thumbnail or poster. */
export function signObjectUrl(cfg: SignerConfig, key: string, now = Date.now(), ttl = MEDIA_URL_TTL_SECONDS) {
  return getSignedUrl({
    url: `https://${cfg.domain}/${encodeKey(key)}`,
    keyPairId: cfg.keyPairId,
    privateKey: cfg.privateKey,
    dateLessThan: new Date(now + ttl * 1000).toISOString(),
  });
}

/**
 * Signed query string that unlocks every object under a prefix, e.g. an HLS folder.
 * The player appends it to the playlist and to each segment request.
 */
export function signPrefixQuery(
  cfg: SignerConfig,
  prefix: string,
  now = Date.now(),
  ttl = MEDIA_URL_TTL_SECONDS,
) {
  if (!prefix.endsWith("/")) throw new Error("Prefix must end with /");
  const resource = `https://${cfg.domain}/${encodeKey(prefix)}*`;
  const epoch = Math.floor((now + ttl * 1000) / 1000);
  const policy = JSON.stringify({
    Statement: [{ Resource: resource, Condition: { DateLessThan: { "AWS:EpochTime": epoch } } }],
  });
  const signed = getSignedUrl({
    url: resource,
    keyPairId: cfg.keyPairId,
    privateKey: cfg.privateKey,
    policy,
  });
  return new URL(signed).search.slice(1);
}
