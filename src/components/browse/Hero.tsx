import { buttonClasses } from "@/components/ui/Button";
import { featuredEvent } from "@/lib/demo-data";

/** Full-bleed banner for the featured event. A muted video loop replaces the gradient once hero clips exist (EF-201). */
export function Hero() {
  const e = featuredEvent;
  return (
    <section aria-labelledby="hero-title" className="relative flex min-h-[70svh] items-end overflow-hidden">
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          backgroundImage: [
            "radial-gradient(60% 70% at 78% 30%, rgba(233,185,73,0.35), transparent 65%)",
            "radial-gradient(55% 60% at 60% 75%, rgba(201,24,74,0.45), transparent 70%)",
            "radial-gradient(40% 50% at 92% 85%, rgba(120,40,160,0.35), transparent 70%)",
            "linear-gradient(120deg, #120a10 0%, #2a0d18 45%, #3a1a10 100%)",
          ].join(","),
        }}
      />
      <div aria-hidden className="from-bg/90 via-bg/40 absolute inset-0 bg-gradient-to-r to-transparent" />
      <div aria-hidden className="from-bg absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t to-transparent" />

      <div className="relative z-10 max-w-3xl px-4 pt-28 pb-16 md:px-12 md:pb-24">
        <p className="text-accent text-sm font-semibold tracking-[0.3em] uppercase">{e.kicker}</p>
        <h1 id="hero-title" className="font-display text-text mt-2 text-7xl leading-[0.9] md:text-9xl">
          {e.title}
        </h1>
        <p className="text-text-muted mt-3 text-sm">
          {e.dates} · {e.functions.length} functions
        </p>
        <p className="text-text/90 mt-4 max-w-xl text-base md:text-lg">{e.blurb}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="#continue" className={buttonClasses("primary", "lg")}>
            <svg aria-hidden viewBox="0 0 24 24" className="size-5 fill-current">
              <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.24-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
            </svg>
            Play highlights
          </a>
          <a href="#sangeeth" className={buttonClasses("secondary", "lg")}>
            Open event
          </a>
        </div>
      </div>
    </section>
  );
}
