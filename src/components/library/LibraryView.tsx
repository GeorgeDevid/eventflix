"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { MediaGrid } from "@/components/albums/MediaGrid";
import { Button } from "@/components/ui/Button";
import { loadMoreLibrary } from "@/server/library-actions";
import type { LibraryItem, LibraryType } from "@/server/library";

const month = (ms: number) =>
  new Date(ms).toLocaleDateString("en-CA", { month: "long", year: "numeric", timeZone: "America/Toronto" });

/** All photos and videos, grouped by month; loads more as you reach the bottom. */
export function LibraryView({
  type,
  initial,
  initialCursor,
}: {
  type: LibraryType;
  initial: LibraryItem[];
  initialCursor: string | null;
}) {
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(initialCursor);
  const [error, setError] = useState(false);
  const [loading, start] = useTransition();
  const sentinel = useRef<HTMLDivElement>(null);

  const more = () => {
    if (!cursor || loading) return;
    start(async () => {
      try {
        const res = await loadMoreLibrary(type, cursor);
        setItems((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.items.filter((m) => !seen.has(m.id))];
        });
        setCursor(res.cursor);
        setError(false);
      } catch {
        setError(true);
      }
    });
  };

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && more(), { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  });

  if (items.length === 0) {
    return (
      <p className="rounded-lg bg-surface p-5 text-text-muted">
        {type === "VIDEO" ? "No videos" : type === "PHOTO" ? "No photos" : "Nothing"} to show yet. Photos and
        videos appear here once they&apos;re in a Public album, or in one of your own.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <MediaGrid items={items.map((m) => ({ ...m, group: month(m.sortAt) }))} />
      <div ref={sentinel} className="flex justify-center py-4">
        {cursor ? (
          <Button variant="secondary" disabled={loading} onClick={more}>
            {loading ? "Loading…" : error ? "Try again" : "Load more"}
          </Button>
        ) : (
          <p className="text-sm text-text-muted">That&apos;s everything.</p>
        )}
      </div>
    </div>
  );
}
