import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import type { DemoAlbum } from "@/lib/demo-data";

function cover(hue: number) {
  return {
    backgroundImage: [
      `radial-gradient(120% 90% at 85% 10%, hsl(${(hue + 30) % 360} 70% 45% / 0.55), transparent 60%)`,
      `radial-gradient(90% 80% at 10% 100%, hsl(${hue} 65% 35% / 0.9), transparent 70%)`,
      `linear-gradient(135deg, hsl(${hue} 45% 22%), hsl(${(hue + 340) % 360} 40% 9%))`,
    ].join(","),
  };
}

function plural(n: number, word: string) {
  return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
}

/** 16:9 album tile. Grows to 1.08× on hover/focus and reveals details. */
export function Tile({ album, className }: { album: DemoAlbum; className?: string }) {
  const photos = album.itemCount - album.videoCount;
  const meta = [
    photos > 0 ? plural(photos, "photo") : null,
    album.videoCount > 0 ? plural(album.videoCount, "video") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const body = (
    <>
      <div className="absolute inset-0" style={cover(album.hue)} />
      {album.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already resized
        <img src={album.coverUrl} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
    </>
  );
  const tileClass = cn(
    "group/tile relative block aspect-video shrink-0 cursor-pointer overflow-hidden rounded-tile bg-surface outline-none",
    "transition-transform duration-200 ease-out hover:z-10 hover:scale-[1.08] focus-visible:z-10 focus-visible:scale-[1.08]",
    className,
  );
  const label = `${album.title}, ${album.functionName}${meta ? `, ${meta}` : ""}`;
  const inner = (
    <>
      {body}
      <div className="absolute top-2 left-2 flex gap-1">
        {album.isNew ? <Badge kind="new" /> : null}
        {album.visibility === "PRIVATE" ? <Badge kind="private" /> : null}
      </div>
      {album.videoCount > 0 ? (
        <svg aria-hidden viewBox="0 0 24 24" className="absolute top-2 right-2 size-5 fill-text/90">
          <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.24-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
        </svg>
      ) : null}
      <div className="absolute inset-x-0 bottom-0 p-2.5 md:p-3">
        <p className="font-display text-xl leading-none tracking-wide text-text md:text-2xl">{album.title}</p>
        <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 group-hover/tile:grid-rows-[1fr] group-focus-visible/tile:grid-rows-[1fr]">
          <div className="overflow-hidden">
            <p className="pt-1 text-xs text-text-muted">
              {album.functionName} · {album.owner}
            </p>
            <p className="text-xs text-text-muted">{meta || "Empty so far"}</p>
          </div>
        </div>
      </div>
      {album.progress !== undefined ? (
        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
          <div className="h-full bg-primary" style={{ width: `${Math.round(album.progress * 100)}%` }} />
        </div>
      ) : null}
    </>
  );
  if (album.href) {
    return (
      <Link href={album.href} aria-label={label} className={tileClass}>
        {inner}
      </Link>
    );
  }
  return (
    <article tabIndex={0} aria-label={label} className={tileClass}>
      {inner}
    </article>
  );
}
