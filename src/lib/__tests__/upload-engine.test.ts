import { describe, expect, it, vi } from "vitest";
import { newResumeState, runPool, uploadFile, withRetry, type PutFn } from "../upload-engine";

const noSleep = async () => {};
const blob = (size: number) => new Blob([new Uint8Array(size)], { type: "video/mp4" });

describe("withRetry", () => {
  it("retries with 1 s, 3 s, 9 s backoff then gives up", async () => {
    const sleeps: number[] = [];
    const fn = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(withRetry(fn, 4, 1000, async (ms) => void sleeps.push(ms))).rejects.toThrow("offline");
    expect(fn).toHaveBeenCalledTimes(4);
    expect(sleeps).toEqual([1000, 3000, 9000]);
  });
});

describe("uploadFile", () => {
  it("sends a small file in one PUT with its content type", async () => {
    const put = vi.fn<PutFn>().mockResolvedValue('"etag"');
    const res = await uploadFile(
      blob(100),
      { kind: "single", key: "k", url: "https://s3/one" },
      put,
      () => {},
      undefined,
      noSleep,
    );
    expect(res).toEqual({});
    expect(put).toHaveBeenCalledWith("https://s3/one", expect.any(Blob), "video/mp4", expect.any(Function));
  });

  it("splits into parts, sends the last partial part, and returns ordered ETags", async () => {
    const sizes: number[] = [];
    const put: PutFn = async (url, body) => {
      sizes.push(body.size);
      return `"e${url.slice(-1)}"`;
    };
    const plan = {
      kind: "multipart" as const,
      key: "k",
      uploadId: "U1",
      partSize: 10,
      urls: ["u1", "u2", "u3"],
    };
    const res = await uploadFile(blob(25), plan, put, () => {}, undefined, noSleep);
    expect(sizes).toEqual([10, 10, 5]);
    expect(res).toEqual({
      uploadId: "U1",
      parts: [
        { partNumber: 1, etag: '"e1"' },
        { partNumber: 2, etag: '"e2"' },
        { partNumber: 3, etag: '"e3"' },
      ],
    });
  });

  it("resumes after a dropped connection without re-sending finished parts", async () => {
    const plan = {
      kind: "multipart" as const,
      key: "k",
      uploadId: "U1",
      partSize: 10,
      urls: ["u1", "u2", "u3"],
    };
    const resume = newResumeState();
    let online = true;
    const sent: string[] = [];
    const put: PutFn = async (url) => {
      if (url === "u2" && !online) throw new Error("Network error");
      sent.push(url);
      return `"${url}"`;
    };
    online = false;
    await expect(uploadFile(blob(25), plan, put, () => {}, resume, noSleep)).rejects.toThrow("Network error");
    expect(sent).toEqual(["u1"]);
    online = true;
    const progress: number[] = [];
    const res = await uploadFile(blob(25), plan, put, (p) => progress.push(p.sent), resume, noSleep);
    expect(sent).toEqual(["u1", "u2", "u3"]);
    expect(progress[0]).toBe(10); // starts from what was already sent
    expect(res.parts).toHaveLength(3);
  });
});

describe("runPool", () => {
  it("never runs more than the limit at once", async () => {
    let active = 0;
    let peak = 0;
    await runPool([1, 2, 3, 4, 5, 6, 7], 4, async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
    });
    expect(peak).toBe(4);
  });
});
