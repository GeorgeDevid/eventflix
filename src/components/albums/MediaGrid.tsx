"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { VideoPlayer } from "./VideoPlayer";

export type GridItem = {
  id: string;
  type: "PHOTO" | "VIDEO";
  status: "PROCESSING" | "READY" | "FAILED";
  thumb: string | null;
  display: string | null;
  stream?: string | null;
  durationSec?: number | null;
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

/** Album grid plus a full-screen viewer (EF-142): arrows, swipe, Esc, slideshow, preloads the next 3. */
export function MediaGrid({ items }: { items: GridItem[] }) {
  const viewable = items.filter((m) => m.status === "READY" && (m.display || m.stream));
  const [index, setIndex] = useState<number | null>(null);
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

  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {items.map((m) => (
          <li
            key={m.id}
            className="relative aspect-square overflow-hidden rounded-tile bg-surface"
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
              <div className="grid size-full place-items-center p-2 text-center text-xs text-text-muted">
                <span>
                  {m.type === "VIDEO" ? "Video" : "Photo"}
                  <br />
                  {m.status === "FAILED" ? "Couldn't process this file" : "Processing…"}
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>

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
              <VideoPlayer key={current.id} src={current.stream} poster={current.thumb} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already resized
              <img src={current.display!} alt="" className="max-h-full max-w-full object-contain" />
            )}
            <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent p-4">
              <span className="text-sm text-text-muted">
                {index! + 1} / {viewable.length}
              </span>
              <div className="flex gap-2">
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
