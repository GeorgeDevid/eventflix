/**
 * Browser upload engine (EF-121): single PUT or multipart, per-part retries with backoff,
 * and resume — finished parts are remembered, so "Retry" only re-sends what's missing.
 */
import type { UploadPlan } from "@/server/s3";

export type PutFn = (
  url: string,
  body: Blob,
  contentType: string | null,
  onProgress: (loaded: number) => void,
) => Promise<string>;

export type FileProgress = { sent: number; total: number };

export type ResumeState = { etags: Map<number, string> };

export const newResumeState = (): ResumeState => ({ etags: new Map() });

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function withRetry<T>(fn: () => Promise<T>, tries = 4, baseMs = 1000, sleep = wait): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      if (attempt < tries - 1) await sleep(baseMs * 3 ** attempt); // 1 s, 3 s, 9 s
    }
  }
  throw last;
}

/** Uploads one file according to its plan. Returns what /complete needs. */
export async function uploadFile(
  file: Blob & { type: string },
  plan: UploadPlan,
  put: PutFn,
  onProgress: (p: FileProgress) => void,
  resume: ResumeState = newResumeState(),
  sleep = wait,
): Promise<{ uploadId?: string; parts?: { partNumber: number; etag: string }[] }> {
  const total = file.size;
  if (plan.kind === "single") {
    await withRetry(
      () => put(plan.url, file, file.type, (loaded) => onProgress({ sent: loaded, total })),
      4,
      1000,
      sleep,
    );
    onProgress({ sent: total, total });
    return {};
  }

  const partBytes = (n: number) => Math.min(plan.partSize, total - (n - 1) * plan.partSize);
  let finished = [...resume.etags.keys()].reduce((sum, n) => sum + partBytes(n), 0);
  onProgress({ sent: finished, total });

  for (let i = 0; i < plan.urls.length; i++) {
    const partNumber = i + 1;
    if (resume.etags.has(partNumber)) continue;
    const start = i * plan.partSize;
    const chunk = file.slice(start, Math.min(start + plan.partSize, total));
    const etag = await withRetry(
      () => put(plan.urls[i], chunk, null, (loaded) => onProgress({ sent: finished + loaded, total })),
      4,
      1000,
      sleep,
    );
    resume.etags.set(partNumber, etag);
    finished += chunk.size;
    onProgress({ sent: finished, total });
  }
  const parts = [...resume.etags.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([partNumber, etag]) => ({ partNumber, etag }));
  return { uploadId: plan.uploadId, parts };
}

/** Runs tasks with at most `limit` in flight. */
export async function runPool<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await task(item);
    }
  });
  await Promise.all(workers);
}

/** XHR-based PUT so the browser reports upload progress. Resolves with the ETag S3 returns. */
export const xhrPut: PutFn = (url, body, contentType, onProgress) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    if (contentType) xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.getResponseHeader("ETag") ?? "");
      else reject(new Error(`Upload failed (${xhr.status}). Retry continues where it stopped.`));
    };
    xhr.onerror = () => reject(new Error("Connection lost. Retry continues where it stopped."));
    xhr.ontimeout = () => reject(new Error("Timed out"));
    xhr.send(body);
  });
