import { createHash } from "node:crypto";

/**
 * Shared secret between this server and Convex. Set EVENTFLIX_SERVER_SECRET directly, or let it
 * be derived from CONVEX_DEPLOY_KEY (the build copies the same value into Convex), so no extra
 * secret has to be created by hand. scripts/convex-secret.mjs uses the same derivation.
 */
export function serverSecret(): string {
  const explicit = process.env.EVENTFLIX_SERVER_SECRET;
  if (explicit) return explicit;
  const deployKey = process.env.CONVEX_DEPLOY_KEY;
  if (deployKey) return createHash("sha256").update(`eventflix-server-secret:v1:${deployKey}`).digest("hex");
  throw new Error("Missing EVENTFLIX_SERVER_SECRET (or CONVEX_DEPLOY_KEY). See .env.example.");
}
