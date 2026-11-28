"use client";

import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import { deleteMediaAction, setCoverAction } from "@/server/album-actions";
import { VideoPlayer } from "./VideoPlayer";

export type GridItem = {
  id: string;
  type: "PHOTO" | "VIDEO";
  status: "PROCESSING" | "READY" | "FAILED";
  thumb: string | null;
  display: string | null;
  stream?: string | null;
  durationSec?: number | null;
  /** Library: where the item lives, shown in the viewer with a link. */
  caption?: string;
  href?: string;
  /** Library: heading shown before the first item of each group, e.g. "December 2026". */
  group?: string;
};

function duration(sec: number) {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

const SLIDESHOW_MS = 5000;

const move = (i: number | null, dir: 1 | -1, count: number) => (i === null ? i : (i + dir + count) % count);

/**
 * Album grid plus a full-screen viewer (EF-142): arrows, swipe, Esc, slideshow, preloads the next 3.
 * With `editable`, the album owner can delete items and pick the cover (EF-143).
 */
export function MediaGrid({
  items,
  albumId,
  editable = false,
  coverId = null,
  openId = null,
  startAt = 0,
}: {
  items: GridItem[];
  albumId?: string;
  editable?: boolean;
  coverId?: string | null;
  /** Opens this item straight away (Continue watching links). */
  openId?: string | null;
  startAt?: number;
}) {
  const viewable = items.filter((m) => m.status === "READY" && (m.display || m.stream));
  const [index, setIndex] = useState<number | null>(() => {
    const at = openId ? viewable.findIndex((m) => m.id === openId) : -1;
    return at >= 0 ? at : null;
  });
  const [playing, setPlaying] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const touchX = useRef<number | null>(null);

  const open = (id: string) => setIndex(viewable.findIndex((m) => m.id === id));
  const close = () => {
    setIndex(null);
    setPlaying(false);
  };
  const count = viewable.length;
  const step = (dir: 1 | -1) => setIndex((i) => move(i, dir, count));

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (index !== null && !d.open) d.showModal();
    if (index === null && d.open) d.close();
  }, [index]);

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setIndex((i) => move(i, 1, count));
      if (e.key === "ArrowLeft") setIndex((i) => move(i, -1, count));
      if (e.key === " ") {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    for (let k = 1; k <= 3; k++) {
      const next = viewable[(index + k) % viewable.length];
      if (next?.display) new Image().src = next.display;
    }
    return () => window.removeEventListener("keydown", onKey);
  }, [index, count, viewable]);

  const onVideo = index !== null && viewable[index]?.type === "VIDEO";
  useEffect(() => {
    if (!playing || onVideo) return;
    const t = setInterval(() => setIndex((i) => move(i, 1, count)), SLIDESHOW_MS);
    return () => clearInterval(t);
  }, [playing, count, onVideo]);

  const current = index === null ? null : viewable[index];

  const [deleting, setDeleting] = useState<GridItem | null>(null);
  const [busy, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const confirmDelete = () =>
    start(async () => {
      if (!deleting || !albumId) return;
      if (current?.id === deleting.id) close();
      await deleteMediaAction(albumId, deleting.id);
      setDeleting(null);
    });
  const makeCover = (id: string) =>
    start(async () => {
      if (!albumId) return;
      const res = await setCoverAction(albumId, id);
      setNote(res.error ?? "Album cover updated.");
    });

  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {items.map((m, i) => (
          <Fragment key={m.id}>
            {m.group && m.group !== items[i - 1]?.group ? (
              <li className="col-span-full pt-4 pb-1 text-lg font-semibold first:pt-0">
                <h2>{m.group}</h2>
              </li>
            ) : null}
            <li
              className="group relative aspect-square overflow-hidden rounded-tile bg-surface"
              data-media-status={m.status}
            >
              {m.status === "READY" && m.thumb ? (
                <button
                  type="button"
                  onClick={() => open(m.id)}
                  className="block size-full transition-transform duration-200 hover:scale-105 focus-visible:scale-105"
                  aria-label={`Open ${m.type === "VIDEO" ? "video" : "photo"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already resized */}
                  <img src={m.thumb} alt="" loading="lazy" className="size-full object-cover" />
                  {m.type === "VIDEO" ? (
                    <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 to-transparent px-2 py-1.5 text-xs">
                      <svg aria-hidden viewBox="0 0 24 24" className="size-4 fill-text">
                        <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.24-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
                      </svg>
                      {m.durationSec ? duration(m.durationSec) : null}
                    </span>
                  ) : null}
                </button>
              ) : (
                <div className="grid size-full place-items-center p-2 pb-10 text-center text-xs text-text-muted">
                  <span>
                    {m.type === "VIDEO" ? "Video" : "Photo"}
                    <br />
                    {m.status === "FAILED" ? "Couldn't process this file" : "Processing…"}
                  </span>
                </div>
              )}
              {editable && coverId === m.id ? (
                <span className="pointer-events-none absolute top-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold">
                  Cover
                </span>
              ) : null}
              {editable ? (
                <button
                  type="button"
                  onClick={() => setDeleting(m)}
                  aria-label={`Delete this ${m.type === "VIDEO" ? "video" : "photo"}`}
                  className="absolute top-2 right-2 rounded-full bg-black/70 p-1.5 opacity-100 transition-opacity hover:bg-danger focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                >
                  <svg aria-hidden viewBox="0 0 24 24" className="size-4 fill-none stroke-current stroke-2">
                    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                  </svg>
                </button>
              ) : null}
            </li>
          </Fragment>
        ))}
      </ul>
      {note ? (
        <p role="status" className="text-sm text-text-muted">
          {note}
        </p>
      ) : null}

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Delete this ${deleting?.type === "VIDEO" ? "video" : "photo"}?`}
        actions={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={busy} onClick={confirmDelete}>
              {busy ? "Deleting…" : "Delete"}
            </Button>
          </>
        }
      >
        It disappears from this album for everyone, along with its thumbnails. This can&apos;t be undone here.
      </Modal>

      <dialog
        ref={dialog}
        onClose={close}
        aria-label="Photo viewer"
        className="m-0 h-dvh max-h-none w-dvw max-w-none bg-black p-0 text-text backdrop:bg-black"
        onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
          touchX.current = null;
        }}
      >
        {current ? (
          <div className="relative grid size-full place-items-center">
            {current.type === "VIDEO" && current.stream ? (
              <VideoPlayer
                key={current.id}
                src={current.stream}
                poster={current.thumb}
                mediaId={current.id}
                startAt={current.id === openId ? startAt : 0}
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already resized
              <img src={current.display!} alt="" className="max-h-full max-w-full object-contain" />
            )}
            <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent p-4">
              <span className="text-sm text-text-muted">
                {index! + 1} / {viewable.length}
                {current.caption && current.href ? (
                  <>
                    {" · "}
                    <a href={current.href} className="text-text underline-offset-2 hover:underline">
                      {current.caption}
                    </a>
                  </>
                ) : null}
              </span>
              <div className="flex gap-2">
                {editable ? (
                  <>
                    <button
                      type="button"
                      disabled={busy || coverId === current.id}
                      onClick={() => makeCover(current.id)}
                      className="rounded bg-white/15 px-3 py-2 text-sm hover:bg-white/25 disabled:opacity-50"
                    >
                      {coverId === current.id ? "Album cover" : "Use as cover"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(current)}
                      className="rounded bg-white/15 px-3 py-2 text-sm hover:bg-danger"
                    >
                      Delete
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="rounded bg-white/15 px-3 py-2 text-sm hover:bg-white/25"
                >
                  {playing ? "Pause slideshow" : "Play slideshow"}
                </button>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close viewer"
                  className="rounded bg-white/15 px-3 py-2 text-sm hover:bg-white/25"
                >
                  ✕
                </button>
              </div>
            </div>
            {viewable.length > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => step(-1)}
                  aria-label="Previous photo"
                  className={cn(
                    "absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-black/50 p-3 text-2xl hover:bg-black/80",
                  )}
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  aria-label="Next photo"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-black/50 p-3 text-2xl hover:bg-black/80"
                >
                  ›
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </dialog>
    </>
  );
}
