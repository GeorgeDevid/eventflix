import "server-only";
import { cloudfrontConfigured, cloudfrontObjectBase, hlsAccessQuery, mediaUrl } from "./cloudfront";
import { s3ViewUrl } from "./s3";

/** Signed, short-lived link to a processed file. Callers must check canView() first. */
export function viewUrl(key: string) {
  return cloudfrontConfigured() ? mediaUrl(key) : s3ViewUrl(key);
}

/** Returns a signer for every segment under one HLS prefix, valid for ttlSeconds. */
export async function segmentSigner(prefix: string, ttlSeconds: number) {
  if (cloudfrontConfigured()) {
    const query = await hlsAccessQuery(prefix, ttlSeconds);
    return async (key: string) => `${cloudfrontObjectBase()}${key}?${query}`;
  }
  return (key: string) => s3ViewUrl(key, ttlSeconds);
}
