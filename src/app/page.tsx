import { Hero } from "@/components/browse/Hero";
import { NavBar } from "@/components/browse/NavBar";
import { Row } from "@/components/browse/Row";
import { Tile } from "@/components/browse/Tile";
import { rows } from "@/lib/demo-data";

export default function HomePage() {
  return (
    <>
      <NavBar />
      <main className="pb-24">
        <Hero />
        <p className="bg-surface text-text-muted relative z-10 mx-4 mb-2 w-fit rounded px-3 py-1.5 text-xs md:mx-12">
          Preview with sample data — real albums arrive in Phase 1.
        </p>
        <div id="events" className="space-y-2">
          {rows.map((row) => (
            <div key={row.id} id={row.id} className="scroll-mt-24">
              <Row title={row.title}>
                {row.albums.map((a) => (
                  <Tile key={a.id} album={a} />
                ))}
              </Row>
            </div>
          ))}
        </div>
      </main>
      <footer className="text-text-muted px-4 pb-10 text-xs md:px-12">
        Eventflix · private family site ·{" "}
        <a className="hover:text-text underline" href="/styleguide">
          Styleguide
        </a>
      </footer>
    </>
  );
}
