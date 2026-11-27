"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { ACCEPT_ATTRIBUTE, checkUpload, MAX_FILES_PER_BATCH } from "@/lib/media";
import { newResumeState, runPool, uploadFile, xhrPut, type ResumeState } from "@/lib/upload-engine";
import type { UploadPlan } from "@/server/s3";

type Status = "waiting" | "uploading" | "done" | "error" | "rejected";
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

  const addFiles = useCallback(
    async (list: FileList | File[]) => {
      const files = Array.from(list).slice(0, MAX_FILES_PER_BATCH);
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
          const res = await fetch(`/api/albums/${albumId}/uploads`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              files: batch.map((r) => ({ name: r.file.name, type: r.file.type, size: r.file.size })),
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error ?? "Could not start the upload");
          // The server answers in the same order, skipping rejected files.
          let a = 0;
          for (const r of batch) {
            const rej = data.rejected.find((x: { name: string }) => x.name === r.file.name.slice(0, 200));
            const acc = data.accepted[a];
            if (acc && acc.name === r.file.name.slice(0, 200)) {
              a++;
              const row = { ...r, mediaId: acc.mediaId, plan: acc.plan };
              patch(r.key, { mediaId: acc.mediaId, plan: acc.plan });
              planned.push(row);
            } else {
              patch(r.key, { status: "rejected", message: rej?.message ?? "Not accepted" });
            }
          }
        } catch (err) {
          for (const r of batch)
            patch(r.key, { status: "error", message: err instanceof Error ? err.message : "Failed" });
        }
      }
      await runPool(planned, CONCURRENCY, send);
      router.refresh();
    },
    [albumId, patch, router, send],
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
          if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors",
          dragging ? "border-accent bg-accent/10" : "border-white/15 bg-surface",
        )}
      >
        <p className="text-lg font-semibold">Drop photos and videos here</p>
        <p className="text-sm text-text-muted">
          JPG, PNG, HEIC, WebP, MP4, MOV · photos up to 50 MB, videos up to 5 GB · {MAX_FILES_PER_BATCH} at a
          time
        </p>
        <Button onClick={() => input.current?.click()}>Choose files</Button>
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

      {rows.length > 0 ? (
        <div className="rounded-lg bg-surface">
          <p className="border-b border-white/10 px-4 py-3 text-sm text-text-muted" aria-live="polite">
            {active > 0
              ? `Uploading ${active} file${active === 1 ? "" : "s"}…`
              : `${done} of ${rows.length} uploaded`}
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
                              : "bg-primary",
                        )}
                        style={{ width: `${r.status === "rejected" ? 100 : pct}%` }}
                        role="progressbar"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${r.file.name} progress`}
                      />
                    </div>
                    <p className={cn("mt-1 text-xs", r.message ? "text-danger" : "text-text-muted")}>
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
                  {r.status !== "done" ? (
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
