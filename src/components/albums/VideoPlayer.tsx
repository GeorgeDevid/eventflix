"use client";

import { useEffect, useRef } from "react";

/** HLS video with automatic quality switching. */
export function VideoPlayer({ src, poster }: { src: string; poster?: string | null }) {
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
        const hls = new Hls({ capLevelToPlayerSize: true });
        hls.loadSource(src);
        hls.attachMedia(ref.current);
        destroy = () => hls.destroy();
      } else if (ref.current.canPlayType("application/vnd.apple.mpegurl")) {
        ref.current.src = src;
      }
    });
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [src]);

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
