"use client";

import { useEffect, useRef } from "react";

const REPORT_EVERY_MS = 10_000;

/** HLS video with automatic quality switching; remembers where you stopped (EF-207). */
export function VideoPlayer({
  src,
  poster,
  mediaId,
  startAt = 0,
}: {
  src: string;
  poster?: string | null;
  mediaId?: string;
  startAt?: number;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let destroy: (() => void) | undefined;
    let cancelled = false;
    // hls.js wherever Media Source works (desktop, Android, iPadOS, iOS 17.1+); native HLS otherwise (older iPhones).
    void import("hls.js").then(({ default: Hls }) => {
      if (cancelled || !ref.current) return;
      if (Hls.isSupported()) {
        const hls = new Hls({ capLevelToPlayerSize: true, startPosition: startAt > 0 ? startAt : -1 });
        hls.loadSource(src);
        hls.attachMedia(ref.current);
        destroy = () => hls.destroy();
      } else if (ref.current.canPlayType("application/vnd.apple.mpegurl")) {
        ref.current.src = startAt > 0 ? `${src}#t=${Math.floor(startAt)}` : src;
      }
    });
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [src, startAt]);

  useEffect(() => {
    const video = ref.current;
    if (!video || !mediaId) return;
    let last = 0;
    const report = (force: boolean) => {
      const now = Date.now();
      if (!force && now - last < REPORT_EVERY_MS) return;
      if (!Number.isFinite(video.currentTime) || video.currentTime === 0) return;
      last = now;
      void fetch(`/api/media/${mediaId}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ position: video.currentTime, duration: video.duration || 0 }),
        keepalive: true, // still sent when the viewer is closed
      }).catch(() => {});
    };
    const onTime = () => report(false);
    const onStop = () => report(true);
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("pause", onStop);
    video.addEventListener("ended", onStop);
    return () => {
      report(true);
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("pause", onStop);
      video.removeEventListener("ended", onStop);
    };
  }, [mediaId]);

  return (
    <video
      ref={ref}
      poster={poster ?? undefined}
      controls
      playsInline
      autoPlay
      className="max-h-full max-w-full bg-black"
      aria-label="Video player"
    />
  );
}
