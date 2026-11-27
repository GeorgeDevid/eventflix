"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { filesFromDrop, fingerprint } from "@/lib/fingerprint";
import { ACCEPT_ATTRIBUTE, checkUpload, MAX_FILES_PER_BATCH } from "@/lib/media";
import { newResumeState, runPool, uploadFile, xhrPut, type ResumeState } from "@/lib/upload-engine";
import type { UploadPlan } from "@/server/s3";

type Status = "waiting" | "uploading" | "done" | "error" | "rejected" | "duplicate";
type Row = {
  key: string;
  file: File;
  status: Status;
  sent: number;
  message?: string;
  mediaId?: string;
  plan?: UploadPlan;
  resume: ResumeState;
};

const CONCURRENCY = 4;
const START_BATCH = 50;

function formatBytes(n: number) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** Owner-only upload panel for one album (EF-121). */
export function Uploader({ albumId }: { albumId: string }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);

  const patch = useCallback((key: string, change: Partial<Row>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...change } : r)));
  }, []);

  const send = useCallback(
    async (row: Row) => {
      if (!row.plan || !row.mediaId) return;
      patch(row.key, { status: "uploading", message: undefined });
      try {
        const body = await uploadFile(
          row.file,
          row.plan,
          xhrPut,
          (p) => patch(row.key, { sent: p.sent }),
          row.resume,
        );
        const res = await fetch(`/api/media/${row.mediaId}/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok)
          throw new Error((await res.json().catch(() => ({}))).error ?? "Could not finish the upload");
        patch(row.key, { status: "done", sent: row.file.size });
      } catch (err) {
        patch(row.key, { status: "error", message: err instanceof Error ? err.message : "Upload failed" });
      }
    },
    [patch],
  );

  const [note, setNote] = useState<string | null>(null);

  /** One round of up to MAX_FILES_PER_BATCH files: fingerprint, ask the server, then upload. */
  const addBatch = useCallback(
    async (files: File[]) => {
      const stamp = Date.now();
      const fresh: Row[] = files.map((file, i) => {
        const check = checkUpload(file.type, file.size);
        return {
          key: `${stamp}-${i}-${file.name}`,
          file,
          status: check.ok ? "waiting" : "rejected",
          message: check.ok ? undefined : check.message,
          sent: 0,
          resume: newResumeState(),
        };
      });
      setRows((prev) => [...fresh, ...prev]);

      const ready = fresh.filter((r) => r.status === "waiting");
      const planned: Row[] = [];
      for (let i = 0; i < ready.length; i += START_BATCH) {
        const batch = ready.slice(i, i + START_BATCH);
        try {
          const prints = await Promise.all(batch.map((r) => fingerprint(r.file).catch(() => undefined)));
          const res = await fetch(`/api/albums/${albumId}/uploads`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              files: batch.map((r, j) => ({
                name: r.file.name,
                type: r.file.type,
                size: r.file.size,
                fingerprint: prints[j],
              })),
            }),
          });
          const data = (await res.json()) as {
            error?: string;
            accepted: { index: number; mediaId: string; plan: UploadPlan }[];
            rejected: { index: number; message: string; duplicate?: boolean }[];
          };
          if (!res.ok) throw new Error(data.error ?? "Could not start the upload");
          // The server answers by position in the batch.
          for (const acc of data.accepted) {
            const r = batch[acc.index];
            if (!r) continue;
            patch(r.key, { mediaId: acc.mediaId, plan: acc.plan });
            planned.push({ ...r, mediaId: acc.mediaId, plan: acc.plan });
          }
          for (const rej of data.rejected) {
            const r = batch[rej.index];
            if (r) patch(r.key, { status: rej.duplicate ? "duplicate" : "rejected", message: rej.message });
          }
        } catch (err) {
          for (const r of batch)
            patch(r.key, { status: "error", message: err instanceof Error ? err.message : "Failed" });
        }
      }
      await runPool(planned, CONCURRENCY, send);
    },
    [albumId, patch, send],
  );

  /** EF-113: any number of files, e.g. a whole folder. Non-media files from folders are skipped quietly. */
  const addFiles = useCallback(
    async (list: FileList | File[], fromFolder = false) => {
      let files = Array.from(list);
      if (fromFolder) {
        const media = files.filter((f) => !f.name.startsWith(".") && checkUpload(f.type, f.size).ok);
        const skipped = files.length - media.length;
        setNote(
          `Found ${media.length} photo${media.length === 1 ? "" : "s"} and video${media.length === 1 ? "" : "s"}` +
            (skipped ? `; skipped ${skipped} other file${skipped === 1 ? "" : "s"}.` : "."),
        );
        files = media;
      }
      for (let i = 0; i < files.length; i += MAX_FILES_PER_BATCH) {
        await addBatch(files.slice(i, i + MAX_FILES_PER_BATCH));
      }
      router.refresh();
    },
    [addBatch, router],
  );

  const retry = async (key: string) => {
    const row = rows.find((r) => r.key === key);
    if (row) {
      await send(row);
      router.refresh();
    }
  };

  const cancel = async (key: string) => {
    const row = rows.find((r) => r.key === key);
    if (!row) return;
    if (row.mediaId) {
      await fetch(`/api/media/${row.mediaId}/abort`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId: row.plan?.kind === "multipart" ? row.plan.uploadId : undefined }),
      }).catch(() => {});
    }
    setRows((prev) => prev.filter((r) => r.key !== key));
  };

  const active = rows.filter((r) => r.status === "uploading" || r.status === "waiting").length;
  const done = rows.filter((r) => r.status === "done").length;
  const skippedDupes = rows.filter((r) => r.status === "duplicate").length;

  return (
    <section aria-label="Upload photos and videos" className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const items = e.dataTransfer.items;
          const hasFolder = Array.from(items).some((i) => i.webkitGetAsEntry?.()?.isDirectory);
          if (hasFolder) void filesFromDrop(items).then((files) => addFiles(files, true));
          else if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors",
          dragging ? "border-accent bg-accent/10" : "border-white/15 bg-surface",
        )}
      >
        <p className="text-lg font-semibold">Drop photos, videos or whole folders here</p>
        <p className="text-sm text-text-muted">
          JPG, PNG, HEIC, WebP, MP4, MOV · photos up to 50 MB, videos up to 5 GB · files already in this album
          are skipped
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => input.current?.click()}>Choose files</Button>
          <Button variant="secondary" onClick={() => folder.current?.click()}>
            Choose a folder
          </Button>
        </div>
        <input
          ref={folder}
          type="file"
          multiple
          className="sr-only"
          aria-label="Choose a folder to upload"
          {...{ webkitdirectory: "" }}
          onChange={(e) => {
            if (e.target.files?.length) void addFiles(e.target.files, true);
            e.target.value = "";
          }}
        />
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          className="sr-only"
          aria-label="Choose files to upload"
          onChange={(e) => {
            if (e.target.files?.length) void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {note ? (
        <p role="status" className="text-sm text-text-muted">
          {note}
        </p>
      ) : null}
      {rows.length > 0 ? (
        <div className="rounded-lg bg-surface">
          <p className="border-b border-white/10 px-4 py-3 text-sm text-text-muted" aria-live="polite">
            {active > 0
              ? `Uploading ${active} file${active === 1 ? "" : "s"}…`
              : `${done} of ${rows.length - skippedDupes} uploaded` +
                (skippedDupes ? ` · ${skippedDupes} already in the album` : "")}
          </p>
          <ul className="max-h-96 divide-y divide-white/10 overflow-y-auto">
            {rows.map((r) => {
              const pct = r.file.size ? Math.round((r.sent / r.file.size) * 100) : 0;
              return (
                <li
                  key={r.key}
                  className="flex items-center gap-3 px-4 py-3 text-sm"
                  data-upload-status={r.status}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{r.file.name}</p>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-white/10">
                      <div
                        className={cn(
                          "h-full transition-[width]",
                          r.status === "error" || r.status === "rejected"
                            ? "bg-danger"
                            : r.status === "done"
                              ? "bg-success"
                              : r.status === "duplicate"
                                ? "bg-white/30"
                                : "bg-primary",
                        )}
                        style={{
                          width: `${r.status === "rejected" || r.status === "duplicate" ? 100 : pct}%`,
                        }}
                        role="progressbar"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${r.file.name} progress`}
                      />
                    </div>
                    <p
                      className={cn(
                        "mt-1 text-xs",
                        r.message && r.status !== "duplicate" ? "text-danger" : "text-text-muted",
                      )}
                    >
                      {r.message ??
                        (r.status === "done"
                          ? `Uploaded · ${formatBytes(r.file.size)}`
                          : `${formatBytes(r.sent)} of ${formatBytes(r.file.size)}`)}
                    </p>
                  </div>
                  {r.status === "error" ? (
                    <Button size="sm" variant="secondary" onClick={() => void retry(r.key)}>
                      Retry
                    </Button>
                  ) : null}
                  {r.status !== "done" && r.status !== "duplicate" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void cancel(r.key)}
                      aria-label={`Remove ${r.file.name}`}
                    >
                      ✕
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
