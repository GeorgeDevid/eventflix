/**
 * Vercel build step: copies the server secret into the Convex deployment (prod or dev key), derived from
 * CONVEX_DEPLOY_KEY exactly as src/server/server-secret.ts does. The value is never printed.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const deployKey = process.env.CONVEX_DEPLOY_KEY;
if (!deployKey) {
  console.error("CONVEX_DEPLOY_KEY is not set. Connect Convex to this Vercel project first.");
  process.exit(1);
}
if (deployKey.startsWith("preview:")) {
  console.log("Preview deploy key; skipping the server secret (preview builds).");
  process.exit(0);
}
const secret =
  process.env.EVENTFLIX_SERVER_SECRET ||
  createHash("sha256").update(`eventflix-server-secret:v1:${deployKey}`).digest("hex");
execFileSync("npx", ["convex", "env", "set", "EVENTFLIX_SERVER_SECRET", secret], {
  stdio: ["ignore", "ignore", "inherit"],
});
console.log("✓ Server secret set in Convex");
