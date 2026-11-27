import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HideAlbumButton } from "@/components/admin/AdminControls";
import { EditAlbumButton, TrashButton, VisibilitySwitch } from "@/components/albums/AlbumControls";
import { NavBar } from "@/components/browse/NavBar";
import { Badge } from "@/components/ui/Badge";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { Uploader } from "@/components/upload/Uploader";
import { MediaGrid } from "@/components/albums/MediaGrid";
import { NotFoundError } from "@/lib/access";
import { getAlbumForViewer } from "@/server/albums";
import { requireUser } from "@/server/auth/session";
import { backend } from "@/server/backend";
import { resumePosition } from "@/server/watch";
import { viewUrl } from "@/server/media-urls";
import { getObjectBuffer, putObjectBuffer } from "@/server/s3";
import { reconcileVideo } from "@/server/video";

export const metadata: Metadata = { title: "Album" };

async function Album({
  params,
  searchParams,
}: {
  params: PageProps<"/albums/[id]">["params"];
  searchParams: PageProps<"/albums/[id]">["searchParams"];
}) {
  const { id } = await params;
  const play = (await searchParams).play;
  const openId = typeof play === "string" ? play : null;
  const user = await requireUser();
  const startAt = openId ? await resumePosition(backend(), user, openId).catch(() => 0) : 0;
  let album;
  try {
    album = await getAlbumForViewer(backend(), user, id);
    // Pick up finished video jobs (meta.json written) before rendering.
    const waiting = album.items.filter((m) => m.type === "VIDEO" && m.status === "PROCESSING");
    if (waiting.length > 0) {
      const storage = { get: getObjectBuffer, put: putObjectBuffer };
      const changed = await Promise.all(waiting.map((m) => reconcileVideo(backend(), m.id, storage)));
      if (changed.some(Boolean)) album = await getAlbumForViewer(backend(), user, id);
    }
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }

  const items = await Promise.all(
    album.items.map(async (m) => ({
      id: m.id,
      type: m.type,
      status: m.status as "PROCESSING" | "READY" | "FAILED",
      thumb:
        m.status !== "READY"
          ? null
          : m.type === "VIDEO"
            ? m.posterKey
              ? await viewUrl(m.posterKey)
              : null
            : m.thumbKey
              ? await viewUrl(m.thumbKey)
              : null,
      display: m.status === "READY" && m.displayKey ? await viewUrl(m.displayKey) : null,
      stream:
        m.status === "READY" && m.type === "VIDEO" && m.hlsKey ? `/api/media/${m.id}/hls/master.m3u8` : null,
      durationSec: m.durationSec,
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
        {album.hiddenAt && album.canEdit ? (
          <p role="status" className="rounded border-l-4 border-l-accent bg-surface px-4 py-3 text-sm">
            A family admin hid this album from everyone else. Only you can see it. Ask George if you&apos;re
            not sure why.
          </p>
        ) : null}
        {album.canModerate && !album.hiddenAt ? (
          <div className="flex items-center gap-2">
            <HideAlbumButton albumId={album.id} title={album.title} />
          </div>
        ) : null}
        {album.canEdit && !album.deletedAt ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-4">
            <VisibilitySwitch albumId={album.id} visibility={album.visibility} title={album.title} />
            <div className="flex flex-wrap gap-2">
              <EditAlbumButton albumId={album.id} title={album.title} description={album.description} />
              <TrashButton albumId={album.id} title={album.title} />
            </div>
          </div>
        ) : null}
      </header>

      {album.canEdit && !album.deletedAt && user.role !== "VIEWER" ? <Uploader albumId={album.id} /> : null}

      <section aria-label="Photos and videos" className="space-y-3">
        {items.length === 0 ? (
          <p className="text-text-muted">Nothing here yet.</p>
        ) : (
          <MediaGrid
            items={items}
            albumId={album.id}
            editable={album.canEdit && !album.deletedAt}
            coverId={album.coverMediaId}
            openId={openId}
            startAt={startAt}
          />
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
          <Album params={props.params} searchParams={props.searchParams} />
        </Suspense>
      </main>
    </>
  );
}
