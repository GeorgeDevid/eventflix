import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signObjectUrl, signPrefixQuery } from "../cloudfront-sign";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const cfg = {
  domain: "d123.cloudfront.net",
  keyPairId: "KTESTKEY",
  privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
};

// CloudFront's URL-safe base64 alphabet.
const unsafe = (s: string) =>
  Buffer.from(s.replace(/-/g, "+").replace(/_/g, "=").replace(/~/g, "/"), "base64");
const now = Date.parse("2027-01-20T12:00:00Z");

describe("signObjectUrl", () => {
  it("produces a canned-policy URL valid for 10 minutes that verifies with the public key", () => {
    const url = new URL(signObjectUrl(cfg, "derived/med_1/thumb_480.webp", now));
    expect(url.origin + url.pathname).toBe("https://d123.cloudfront.net/derived/med_1/thumb_480.webp");
    const expires = Number(url.searchParams.get("Expires"));
    expect(expires).toBe(Math.floor(now / 1000) + 600);
    expect(url.searchParams.get("Key-Pair-Id")).toBe("KTESTKEY");

    const policy = JSON.stringify({
      Statement: [
        { Resource: url.origin + url.pathname, Condition: { DateLessThan: { "AWS:EpochTime": expires } } },
      ],
    });
    const ok = verify("RSA-SHA1", Buffer.from(policy), publicKey, unsafe(url.searchParams.get("Signature")!));
    expect(ok).toBe(true);
  });
});

describe("signPrefixQuery", () => {
  it("signs a wildcard policy for an HLS folder", () => {
    const q = new URLSearchParams(signPrefixQuery(cfg, "derived/med_1/hls/", now));
    const policy = unsafe(q.get("Policy")!).toString();
    expect(JSON.parse(policy).Statement[0].Resource).toBe("https://d123.cloudfront.net/derived/med_1/hls/*");
    expect(verify("RSA-SHA1", Buffer.from(policy), publicKey, unsafe(q.get("Signature")!))).toBe(true);
  });
  it("requires a folder prefix", () => {
    expect(() => signPrefixQuery(cfg, "derived/med_1/hls", now)).toThrow();
  });
});
