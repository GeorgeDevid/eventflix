import Link from "next/link";
import { Badge } from "@/components/ui/Badge";

type Card = {
  id: string;
  title: string;
  visibility: "PUBLIC" | "PRIVATE";
  itemCount: number;
  event: { title: string };
  function: { name: string } | null;
  _count: { items: number };
};

function hueFor(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function AlbumCard({ album }: { album: Card }) {
  const hue = hueFor(album.id);
  return (
    <Link
      href={`/albums/${album.id}`}
      className="group block overflow-hidden rounded-lg bg-surface ring-1 ring-white/5 transition hover:ring-accent/60"
    >
      <div
        className="relative aspect-video"
        style={{
          background: `linear-gradient(135deg, hsl(${hue} 45% 26%), hsl(${(hue + 330) % 360} 40% 9%))`,
        }}
      >
        <div className="absolute top-2 left-2">
          <Badge kind={album.visibility === "PUBLIC" ? "public" : "private"} />
        </div>
        <p className="absolute inset-x-3 bottom-2 font-display text-2xl leading-none">{album.title}</p>
      </div>
      <div className="px-3 py-2.5 text-xs text-text-muted">
        <p>
          {album.event.title}
          {album.function ? ` · ${album.function.name}` : ""}
        </p>
        <p>
          {album.itemCount} item{album.itemCount === 1 ? "" : "s"}
          {album._count.items > 0 ? ` · ${album._count.items} processing` : ""}
        </p>
      </div>
    </Link>
  );
}
