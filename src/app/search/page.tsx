import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NavBar } from "@/components/browse/NavBar";
import { Tile } from "@/components/browse/Tile";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { requireUser } from "@/server/auth/session";
import { backend } from "@/server/backend";
import { searchAll } from "@/server/browse";

export const metadata: Metadata = { title: "Search" };

async function Results({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const raw = (await searchParams).q;
  const q = (typeof raw === "string" ? raw : "").trim();
  const user = await requireUser();
  const { albums, events } = q ? await searchAll(backend(), user, q) : { albums: [], events: [] };

  return (
    <div className="space-y-8">
      <form action="/search" role="search" className="flex gap-2">
        <label htmlFor="q" className="sr-only">
          Search albums, events, functions and people
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          autoFocus
          placeholder="Search albums, events, functions, people…"
          className="h-12 flex-1 rounded border border-white/10 bg-surface-raised px-4 text-base"
        />
        <button type="submit" className="h-12 rounded bg-primary px-5 font-semibold hover:bg-primary-hover">
          Search
        </button>
      </form>

      {!q ? (
        <p className="text-text-muted">
          Try a function like &ldquo;sangeeth&rdquo;, an event, or someone&apos;s name.
        </p>
      ) : albums.length === 0 && events.length === 0 ? (
        <p className="text-text-muted">
          Nothing matches &ldquo;{q}&rdquo;. Albums that are Private to someone else never show here.
        </p>
      ) : (
        <>
          {events.length ? (
            <section className="space-y-2">
              <h2 className="text-lg font-semibold">Events</h2>
              <ul className="flex flex-wrap gap-2">
                {events.map((e) => (
                  <li key={e.id}>
                    <Link
                      href={`/events/${e.id}`}
                      className="block rounded bg-surface px-4 py-2 hover:bg-surface-raised"
                    >
                      {e.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {albums.length ? (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">
                {albums.length} album{albums.length === 1 ? "" : "s"}
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {albums.map((a) => (
                  <Tile key={a.id} album={a} className="w-full" />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <>
      <NavBar />
      <main className="mx-auto w-full max-w-6xl px-4 pt-28 pb-16 md:px-8">
        <h1 className="mb-6 text-3xl font-bold">Search</h1>
        <Suspense fallback={<RowSkeleton tiles={4} />}>
          <Results searchParams={props.searchParams} />
        </Suspense>
      </main>
    </>
  );
}
