import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/Wordmark";
import { Tile } from "@/components/browse/Tile";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { RowSkeleton, Skeleton } from "@/components/ui/Skeleton";
import { rows } from "@/lib/demo-data";
import { Interactive } from "./Interactive";

export const metadata: Metadata = { title: "Styleguide" };

const tokens = [
  ["bg", "#0E0E12", "Page background"],
  ["surface", "#17171E", "Rows, cards, modals"],
  ["surface-raised", "#23232D", "Hovered tile, menus"],
  ["primary", "#C9184A", "Main buttons, progress"],
  ["primary-hover", "#A4133C", "Button hover"],
  ["accent", "#E9B949", "Logo, New, focus ring"],
  ["text", "#F5F5F7", "Headings, body"],
  ["text-muted", "#A1A1AA", "Metadata, captions"],
  ["success", "#3CCB7F", "Upload complete"],
  ["danger", "#F25C54", "Errors, delete"],
  ["private", "#6B7280", "Lock badge"],
] as const;

const scale = [48, 32, 24, 18, 16, 14, 12];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t border-white/10 pt-8">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default function StyleguidePage() {
  const sample = rows[1].albums.slice(0, 3);
  const mine = rows[rows.length - 1].albums;
  return (
    <main className="mx-auto w-full max-w-6xl space-y-10 px-4 py-12 md:px-8">
      <header className="space-y-4">
        <Wordmark size="lg" />
        <p className="max-w-2xl text-text-muted">
          Design system v0 (EF-004). Dark theme only. Streaming-style layout with Eventflix&rsquo;s own brand:
          crimson and kasavu gold on near-black.
        </p>
      </header>

      <Section title="Colour tokens">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {tokens.map(([name, hex, use]) => (
            <div key={name} className="overflow-hidden rounded-lg bg-surface ring-1 ring-white/10">
              <div className="h-16" style={{ background: hex }} />
              <div className="p-3 text-sm">
                <p className="font-semibold">{name}</p>
                <p className="font-mono text-xs text-text-muted">{hex}</p>
                <p className="text-xs text-text-muted">{use}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Typography">
        <p className="font-display text-6xl leading-none">Bebas Neue · Hero titles</p>
        <div className="space-y-2">
          {scale.map((px) => (
            <p key={px} style={{ fontSize: px }} className="leading-tight">
              <span className="mr-3 inline-block w-12 font-mono text-xs text-text-muted">{px}px</span>
              Inter · The Sangeeth Night videos are up
            </p>
          ))}
        </div>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Delete album</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
        </div>
      </Section>

      <Section title="Inputs">
        <div className="grid max-w-2xl gap-4 md:grid-cols-2">
          <Input label="Album title" placeholder="Reception — Anu's phone" hint="Shown on the tile." />
          <Input label="Password" type="password" defaultValue="short" error="Use at least 10 characters." />
        </div>
      </Section>

      <Section title="Badges">
        <div className="flex flex-wrap gap-2">
          <Badge kind="public" />
          <Badge kind="private" />
          <Badge kind="new" />
          <Badge kind="processing" />
        </div>
      </Section>

      <Section title="Tiles (hover or tab to focus)">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {[...sample, ...mine].map((a) => (
            <Tile key={a.id} album={a} />
          ))}
          <Tile album={{ ...rows[0].albums[0], id: "progress" }} />
        </div>
      </Section>

      <Section title="Skeletons">
        <Skeleton className="h-8 w-64" />
        <div className="-mx-4 md:-mx-12">
          <RowSkeleton />
        </div>
      </Section>

      <Section title="Modal and toast">
        <Interactive />
      </Section>
    </main>
  );
}
