/**
 * Seeds the three weddings, their functions and the owner account (EF-003), then prints the
 * owner's one-time password link. Safe to re-run.
 * Run: npm run db:seed   (needs NEXT_PUBLIC_CONVEX_URL, OWNER_EMAIL, and the server secret)
 * The Vercel build runs it automatically when OWNER_EMAIL is set.
 */
import "dotenv/config";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { convexUrl } from "../src/server/backend";
import { serverSecret } from "../src/server/server-secret";
import { newToken, sha256 } from "../src/server/tokens";

async function main() {
  const ownerEmail = process.env.OWNER_EMAIL;
  if (!ownerEmail) throw new Error("Set OWNER_EMAIL to the owner's sign-in email before seeding.");
  const token = newToken();
  const client = new ConvexHttpClient(convexUrl());
  const result = await client.mutation(api.seed.run, {
    secret: serverSecret(),
    ownerEmail,
    ownerName: process.env.OWNER_NAME ?? "George",
    inviteTokenHash: sha256(token),
    inviteExpiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });
  for (const line of result.seeded) console.log(`✓ ${line}`);
  if (result.inviteCreated) {
    const base =
      process.env.APP_URL ??
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : "http://localhost:3000");
    console.log(`\nSet your password (valid 7 days, works once):\n${base}/invite/${token}\n`);
  } else {
    console.log("Owner already has a password; no new link.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
