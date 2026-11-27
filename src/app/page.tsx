import Link from "next/link";
import { Suspense } from "react";
import { Hero } from "@/components/browse/Hero";
import { NavBar } from "@/components/browse/NavBar";
import { Row } from "@/components/browse/Row";
import { Tile } from "@/components/browse/Tile";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { requireUser } from "@/server/auth/session";
import { backend } from "@/server/backend";
import { getHome } from "@/server/browse";

async function Home() {
  const user = await requireUser();
  const { hero, rows } = await getHome(backend(), user);
  const canUpload = user.role !== "VIEWER";
  return (
    <>
      <Hero event={hero} canUpload={canUpload} />
      <div id="events" className="relative z-10 -mt-10 space-y-6">
        {rows.length === 0 ? (
          <p className="mx-4 max-w-xl rounded-lg bg-surface p-5 text-text-muted md:mx-12">
            No albums to show yet.{" "}
            {canUpload ? (
              <>
                Start one from{" "}
                <Link href="/my" className="text-text underline">
                  My Eventflix
                </Link>
                , add photos, and switch it to Public when you&apos;re ready for the family to see it.
              </>
            ) : (
              "Albums appear here as soon as someone shares one."
            )}
          </p>
        ) : (
          rows.map((row) => (
            <div key={row.id} id={row.id} className="scroll-mt-24">
              <Row title={row.title}>
                {row.albums.map((a) => (
                  <Tile key={a.id} album={a} />
                ))}
              </Row>
            </div>
          ))
        )}
      </div>
    </>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-8 px-4 pt-[50svh] md:px-12">
      <RowSkeleton tiles={5} />
      <RowSkeleton tiles={5} />
    </div>
  );
}

export default function HomePage() {
  return (
    <>
      <NavBar />
      <main className="pb-24">
        <Suspense fallback={<HomeSkeleton />}>
          <Home />
        </Suspense>
      </main>
      <footer className="px-4 pb-10 text-xs text-text-muted md:px-12">
        Eventflix · private family site ·{" "}
        <Link href="/help" className="underline hover:text-text">
          How it works
        </Link>
      </footer>
    </>
  );
}
