import { describe, expect, it } from "vitest";
import { fingerprint } from "../fingerprint";

const blob = (bytes: number, fill: (i: number) => number) => {
  const a = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i++) a[i] = fill(i);
  return new Blob([a]);
};

describe("fingerprint", () => {
  it("is stable, has the fp1 format, and changes with content, size or the file's ends", async () => {
    const a = blob(5 * 1024 * 1024, (i) => i % 251);
    const fa = await fingerprint(a);
    expect(fa).toMatch(/^fp1:[0-9a-f]{64}$/);
    expect(await fingerprint(blob(5 * 1024 * 1024, (i) => i % 251))).toBe(fa);
    expect(
      await fingerprint(blob(5 * 1024 * 1024, (i) => (i === 5 * 1024 * 1024 - 1 ? 7 : i % 251))),
    ).not.toBe(fa);
    expect(await fingerprint(blob(5 * 1024 * 1024 + 1, (i) => i % 251))).not.toBe(fa);
    expect(await fingerprint(blob(10, () => 1))).not.toBe(await fingerprint(blob(10, () => 2)));
  });
});
