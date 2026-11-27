import type { Metadata } from "next";
import { Suspense } from "react";
import { AlbumCard } from "@/components/albums/AlbumCard";
import { NewAlbumForm } from "@/components/albums/NewAlbumForm";
import { RestoreButton } from "@/components/albums/RestoreButton";
import { NavBar } from "@/components/browse/NavBar";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { listEventsWithFunctions, listMyAlbums } from "@/server/albums";
import { requireUser } from "@/server/auth/session";
import { backend } from "@/server/backend";

export const metadata: Metadata = { title: "My Eventflix" };

async function Mine() {
  const user = await requireUser();
  const [{ active, trashed }, events] = await Promise.all([
    listMyAlbums(backend(), user),
    listEventsWithFunctions(backend()),
  ]);
  const canCreate = user.role !== "VIEWER";

  return (
    <div className="space-y-12">
      <header>
        <h1 className="text-3xl font-bold">My Eventflix</h1>
        <p className="mt-1 text-text-muted">Your albums, Public and Private.</p>
      </header>

      {canCreate ? (
        <section className="space-y-4 rounded-lg bg-surface p-6">
          <h2 className="text-xl font-semibold">New album</h2>
          <NewAlbumForm events={events} />
        </section>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">My albums ({active.length})</h2>
        {active.length === 0 ? (
          <p className="text-text-muted">
            No albums yet.{canCreate ? " Create one above, then add photos and videos." : ""}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {active.map((a) => (
              <AlbumCard key={a.id} album={a} />
            ))}
          </div>
        )}
      </section>

      {trashed.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Trash</h2>
          <p className="text-sm text-text-muted">
            Albums here are deleted for good 30 days after you trash them.
          </p>
          <ul className="divide-y divide-white/10 rounded-lg bg-surface">
            {trashed.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>
                  {a.title} <span className="text-text-muted">· {a.itemCount} items</span>
                </span>
                <RestoreButton albumId={a.id} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default function MyPage() {
  return (
    <>
      <NavBar />
      <main className="mx-auto w-full max-w-6xl px-4 pt-28 pb-16 md:px-8">
        <Suspense fallback={<RowSkeleton tiles={4} />}>
          <Mine />
        </Suspense>
      </main>
    </>
  );
}
