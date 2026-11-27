import "server-only";
import { cloudfrontConfigured, mediaUrl } from "./cloudfront";
import { s3ViewUrl } from "./s3";

/** Signed, short-lived link to a processed file. Callers must check canView() first. */
export function viewUrl(key: string) {
  return cloudfrontConfigured() ? mediaUrl(key) : s3ViewUrl(key);
}
