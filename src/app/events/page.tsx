import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NavBar } from "@/components/browse/NavBar";
import { EventForm } from "@/components/events/EventForm";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { requireUser } from "@/server/auth/session";
import { backend } from "@/server/backend";
import { listEvents } from "@/server/events";

export const metadata: Metadata = { title: "Events" };

async function Events() {
  const user = await requireUser();
  const events = await listEvents(backend(), user);
  const canManage = user.role === "OWNER" || user.role === "ADMIN";
  return (
    <div className="space-y-10">
      <h1 className="text-3xl font-bold">Events</h1>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {events.map((e) => (
          <li key={e.id}>
            <Link
              href={`/events/${e.id}`}
              className="group relative block aspect-video overflow-hidden rounded-tile bg-surface outline-none focus-visible:ring-2 focus-visible:ring-text"
            >
              {e.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already resized
                <img
                  src={e.coverUrl}
                  alt=""
                  className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <div
                  aria-hidden
                  className="absolute inset-0 bg-[linear-gradient(135deg,#2a0d18,#120a10_60%,#3a1a10)]"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-4">
                {e.isFeatured ? (
                  <p className="text-xs font-semibold tracking-[0.2em] text-accent uppercase">Featured</p>
                ) : null}
                <p className="font-display text-3xl leading-none">{e.title}</p>
                <p className="mt-1 text-xs text-text-muted">
                  {[
                    e.dates,
                    `${e.functions.length} function${e.functions.length === 1 ? "" : "s"}`,
                    `${e.albumCount} album${e.albumCount === 1 ? "" : "s"}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {canManage ? (
        <section className="max-w-3xl space-y-4 rounded-lg bg-surface p-6">
          <h2 className="text-xl font-semibold">New event</h2>
          <EventForm />
        </section>
      ) : null}
    </div>
  );
}

export default function EventsPage() {
  return (
    <>
      <NavBar />
      <main className="mx-auto w-full max-w-6xl px-4 pt-28 pb-16 md:px-8">
        <Suspense fallback={<RowSkeleton tiles={3} />}>
          <Events />
        </Suspense>
      </main>
    </>
  );
}
