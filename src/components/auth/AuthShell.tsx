import type { ReactNode } from "react";
import { Wordmark } from "@/components/Wordmark";

const baseHues = [345, 40, 285, 20, 200, 45, 300, 160, 25, 195, 330, 55, 5, 260, 175, 15, 230, 350];
const collageHues = [...baseHues, ...baseHues.slice().reverse(), ...baseHues];

/** Blurred collage behind a centred card — becomes public family photos once they exist. */
export function AuthShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="relative grid min-h-svh place-items-center overflow-hidden px-4 py-16">
      <div
        aria-hidden
        className="absolute inset-0 grid scale-110 grid-cols-4 content-center gap-2 blur-sm md:grid-cols-6"
      >
        {collageHues.map((h, i) => (
          <div
            key={i}
            className="aspect-video rounded-tile"
            style={{
              background: `linear-gradient(135deg, hsl(${h} 50% 30%), hsl(${(h + 330) % 360} 45% 10%))`,
            }}
          />
        ))}
      </div>
      <div aria-hidden className="absolute inset-0 bg-bg/75" />
      <div className="relative w-full max-w-md rounded-lg bg-black/75 p-8 shadow-2xl md:p-12">
        <Wordmark size="md" />
        <h1 className="mt-8 text-3xl font-bold">{title}</h1>
        {intro ? <div className="mt-2 text-sm text-text-muted">{intro}</div> : null}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
