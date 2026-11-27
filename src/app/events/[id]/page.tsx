import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NavBar } from "@/components/browse/NavBar";
import { Row } from "@/components/browse/Row";
import { Tile } from "@/components/browse/Tile";
import { EditEventButton } from "@/components/events/EditEventButton";
import { buttonClasses } from "@/components/ui/Button";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { NotFoundError } from "@/lib/access";
import { requireUser } from "@/server/auth/session";
import { backend } from "@/server/backend";
import { getEvent } from "@/server/events";

export const metadata: Metadata = { title: "Event" };

const isoDay = (ms: number | null) => (ms ? new Date(ms).toISOString().slice(0, 10) : "");

async function Event({ params }: { params: PageProps<"/events/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireUser();
  let event;
  try {
    event = await getEvent(backend(), user, id);
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
  const canUpload = user.role !== "VIEWER";

  return (
    <>
      <section className="relative flex min-h-[48svh] items-end overflow-hidden">
        <div
          aria-hidden
          className="absolute inset-0 bg-[linear-gradient(120deg,#120a10,#2a0d18_45%,#3a1a10)]"
        />
        {event.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already resized
          <img src={event.imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
        ) : null}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-bg/90 via-bg/50 to-transparent" />
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-bg to-transparent"
        />
        <div className="relative z-10 px-4 pt-28 pb-10 md:px-12">
          <p className="text-sm">
            <Link href="/events" className="text-text-muted hover:text-text">
              ← Events
            </Link>
          </p>
          <h1 className="mt-3 font-display text-6xl leading-[0.9] md:text-8xl">{event.title}</h1>
          <p className="mt-3 text-sm text-text-muted">
            {[
              event.dates,
              `${event.functions.length} functions`,
              `${event.albumCount} album${event.albumCount === 1 ? "" : "s"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {canUpload ? (
              <Link href="/my" className={buttonClasses("primary", "sm")}>
                Add an album
              </Link>
            ) : null}
            {event.canManage ? (
              <EditEventButton
                initial={{
                  id: event.id,
                  title: event.title,
                  startDate: isoDay(event.startDate),
                  endDate: isoDay(event.endDate),
                  isFeatured: event.isFeatured,
                  functions: event.functions.map((f) => f.name),
                }}
              />
            ) : null}
          </div>
        </div>
      </section>

      <div className="space-y-8">
        {event.groups.map((g) => (
          <div key={g.id} id={`fn-${g.id}`} className="scroll-mt-24">
            {g.albums.length ? (
              <Row title={g.name}>
                {g.albums.map((a) => (
                  <Tile key={a.id} album={a} />
                ))}
              </Row>
            ) : (
              <section className="px-4 md:px-12" aria-label={g.name}>
                <h2 className="mb-2 text-lg font-semibold md:text-xl">{g.name}</h2>
                <p className="text-sm text-text-muted">No albums yet.</p>
              </section>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

export default function EventPage(props: PageProps<"/events/[id]">) {
  return (
    <>
      <NavBar />
      <main className="pb-24">
        <Suspense
          fallback={
            <div className="px-4 pt-[40svh] md:px-12">
              <RowSkeleton tiles={5} />
            </div>
          }
        >
          <Event params={props.params} />
        </Suspense>
      </main>
    </>
  );
}
