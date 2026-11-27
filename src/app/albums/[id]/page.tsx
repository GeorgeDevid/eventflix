import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TrashButton, VisibilitySwitch } from "@/components/albums/AlbumControls";
import { NavBar } from "@/components/browse/NavBar";
import { Badge } from "@/components/ui/Badge";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { Uploader } from "@/components/upload/Uploader";
import { NotFoundError } from "@/lib/access";
import { getAlbumForViewer } from "@/server/albums";
import { requireUser } from "@/server/auth/session";
import { cloudfrontConfigured, mediaUrl } from "@/server/cloudfront";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Album" };

async function Album({ params }: { params: PageProps<"/albums/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireUser();
  let album;
  try {
    album = await getAlbumForViewer(db(), user, id);
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }

  const signThumbs = cloudfrontConfigured();
  const items = await Promise.all(
    album.items.map(async (m) => ({
      ...m,
      thumb: m.status === "READY" && m.thumbKey && signThumbs ? await mediaUrl(m.thumbKey) : null,
    })),
  );
  const processing = items.filter((m) => m.status === "PROCESSING").length;

  return (
    <div className="space-y-10">
      <header className="space-y-4">
        <p className="text-sm text-text-muted">
          {album.event.title}
          {album.function ? ` · ${album.function.name}` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-5xl leading-none md:text-6xl">{album.title}</h1>
          {album.deletedAt ? (
            <Badge kind="processing" />
          ) : (
            <Badge kind={album.visibility === "PUBLIC" ? "public" : "private"} />
          )}
        </div>
        {album.description ? <p className="max-w-2xl text-text-muted">{album.description}</p> : null}
        <p className="text-sm text-text-muted">
          By {album.owner.name} · {album.itemCount} item{album.itemCount === 1 ? "" : "s"}
          {processing > 0 ? ` · ${processing} still processing` : ""}
        </p>
        {album.canEdit && !album.deletedAt ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-4">
            <VisibilitySwitch albumId={album.id} visibility={album.visibility} title={album.title} />
            <TrashButton albumId={album.id} title={album.title} />
          </div>
        ) : null}
      </header>

      {album.canEdit && !album.deletedAt && user.role !== "VIEWER" ? <Uploader albumId={album.id} /> : null}

      <section aria-label="Photos and videos" className="space-y-3">
        {items.length === 0 ? (
          <p className="text-text-muted">Nothing here yet.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {items.map((m) => (
              <li
                key={m.id}
                className="relative aspect-square overflow-hidden rounded-tile bg-surface"
                data-media-status={m.status}
              >
                {m.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element -- signed CloudFront URL, already resized
                  <img src={m.thumb} alt="" loading="lazy" className="size-full object-cover" />
                ) : (
                  <div className="grid size-full place-items-center p-2 text-center text-xs text-text-muted">
                    <span>
                      {m.type === "VIDEO" ? "Video" : "Photo"}
                      <br />
                      Processing…
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function AlbumPage(props: PageProps<"/albums/[id]">) {
  return (
    <>
      <NavBar />
      <main className="mx-auto w-full max-w-6xl px-4 pt-28 pb-16 md:px-8">
        <p className="mb-6 text-sm">
          <Link href="/my" className="text-text-muted hover:text-text">
            ← My Eventflix
          </Link>
        </p>
        <Suspense fallback={<RowSkeleton tiles={5} />}>
          <Album params={props.params} />
        </Suspense>
      </main>
    </>
  );
}
