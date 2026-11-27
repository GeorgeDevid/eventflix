import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";

export type HeroEvent = {
  id: string;
  title: string;
  dates: string | null;
  functions: string[];
  albumCount: number;
  imageUrl: string | null;
  firstAlbumId: string | null;
};

const gradient = [
  "radial-gradient(60% 70% at 78% 30%, rgba(233,185,73,0.35), transparent 65%)",
  "radial-gradient(55% 60% at 60% 75%, rgba(201,24,74,0.45), transparent 70%)",
  "radial-gradient(40% 50% at 92% 85%, rgba(120,40,160,0.35), transparent 70%)",
  "linear-gradient(120deg, #120a10 0%, #2a0d18 45%, #3a1a10 100%)",
].join(",");

/** Full-bleed banner for the featured event (EF-201). Shows its best photo, or a warm gradient until there is one. */
export function Hero({ event, canUpload }: { event: HeroEvent | null; canUpload: boolean }) {
  const title = event?.title ?? "Eventflix";
  return (
    <section aria-labelledby="hero-title" className="relative flex min-h-[70svh] items-end overflow-hidden">
      <div aria-hidden className="absolute inset-0" style={{ backgroundImage: gradient }} />
      {event?.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already resized
        <img src={event.imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
      ) : null}
      <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-bg/90 via-bg/40 to-transparent" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-bg to-transparent" />

      <div className="relative z-10 max-w-3xl px-4 pt-28 pb-16 md:px-12 md:pb-24">
        <p className="text-sm font-semibold tracking-[0.3em] text-accent uppercase">
          {event ? "Featured event" : "Welcome"}
        </p>
        <h1 id="hero-title" className="mt-2 font-display text-6xl leading-[0.9] text-text md:text-8xl">
          {title}
        </h1>
        {event ? (
          <p className="mt-3 text-sm text-text-muted">
            {[
              event.dates,
              event.functions.length ? `${event.functions.length} functions` : null,
              `${event.albumCount} album${event.albumCount === 1 ? "" : "s"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : null}
        {event?.functions.length ? (
          <p className="mt-4 max-w-xl text-base text-text/90 md:text-lg">{event.functions.join(" · ")}</p>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-3">
          {event?.firstAlbumId ? (
            <Link href={`/albums/${event.firstAlbumId}`} className={buttonClasses("primary", "lg")}>
              <svg aria-hidden viewBox="0 0 24 24" className="size-5 fill-current">
                <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.24-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
              </svg>
              Watch
            </Link>
          ) : null}
          {event ? (
            <Link href={`/events/${event.id}`} className={buttonClasses("secondary", "lg")}>
              Open event
            </Link>
          ) : null}
          {canUpload && !event?.firstAlbumId ? (
            <Link href="/my" className={buttonClasses("primary", "lg")}>
              Add the first album
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
