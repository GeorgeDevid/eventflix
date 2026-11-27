import { hash, verify } from "@node-rs/argon2";
import { createHash } from "node:crypto";

export const MIN_PASSWORD_LENGTH = 10;

// OWASP-recommended argon2id settings (19 MiB, 2 iterations).
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string) {
  return hash(password, OPTIONS);
}

export async function verifyPassword(stored: string, password: string) {
  try {
    return await verify(stored, password);
  } catch {
    return false;
  }
}

/** A real hash to verify against when the email is unknown, so timing doesn't reveal which emails exist. */
let dummy: Promise<string> | undefined;
export function dummyHash() {
  dummy ??= hashPassword("eventflix-timing-guard-not-a-real-password");
  return dummy;
}

export type PasswordProblem = "too-short" | "too-long" | "breached";

export const passwordMessages: Record<PasswordProblem, string> = {
  "too-short": `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
  "too-long": "Use 200 characters or fewer.",
  breached: "This password has appeared in a data breach. Please choose another.",
};

/**
 * Length rules, plus a Have I Been Pwned k-anonymity check (only the first 5 characters of the SHA-1 leave the server).
 * If the breach service is unreachable, the password is allowed rather than locking people out.
 */
export async function checkPassword(
  password: string,
  fetcher: typeof fetch = fetch,
): Promise<PasswordProblem | null> {
  if (password.length < MIN_PASSWORD_LENGTH) return "too-short";
  if (password.length > 200) return "too-long";
  const sha1 = createHash("sha1").update(password).digest("hex").toUpperCase();
  try {
    const res = await fetcher(`https://api.pwnedpasswords.com/range/${sha1.slice(0, 5)}`, {
      headers: { "Add-Padding": "true" },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const suffix = sha1.slice(5);
    const hit = (await res.text()).split("\n").some((line) => {
      const [hashSuffix, count] = line.trim().split(":");
      return hashSuffix === suffix && Number(count) > 0;
    });
    return hit ? "breached" : null;
  } catch {
    return null;
  }
}
