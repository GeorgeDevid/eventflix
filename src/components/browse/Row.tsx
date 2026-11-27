"use client";

import { useRef, type ReactNode } from "react";

function Arrow({ dir }: { dir: "left" | "right" }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-7 fill-none stroke-current stroke-[2.5]">
      <path
        d={dir === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Horizontally scrolling row: arrows on desktop, swipe on touch. */
export function Row({ title, children }: { title: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);

  const scroll = (dir: 1 | -1) => {
    const el = track.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: "smooth" });
  };

  return (
    <section className="group/row relative" aria-label={title}>
      <h2 className="text-text mb-2 px-4 text-lg font-semibold md:px-12 md:text-xl">{title}</h2>
      <div className="relative">
        <button
          type="button"
          aria-label={`Scroll ${title} left`}
          onClick={() => scroll(-1)}
          className="bg-bg/60 text-text absolute inset-y-0 left-0 z-20 hidden w-12 items-center justify-center opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 md:flex"
        >
          <Arrow dir="left" />
        </button>
        <div
          ref={track}
          className="no-scrollbar flex snap-x gap-2 overflow-x-auto scroll-smooth px-4 py-6 md:scroll-px-12 md:px-12 [&>*]:w-[40%] [&>*]:snap-start sm:[&>*]:w-[30%] lg:[&>*]:w-[calc((100%-2.5rem)/6)]"
        >
          {children}
        </div>
        <button
          type="button"
          aria-label={`Scroll ${title} right`}
          onClick={() => scroll(1)}
          className="bg-bg/60 text-text absolute inset-y-0 right-0 z-20 hidden w-12 items-center justify-center opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 md:flex"
        >
          <Arrow dir="right" />
        </button>
      </div>
    </section>
  );
}
