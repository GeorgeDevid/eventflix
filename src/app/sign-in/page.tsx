import type { Metadata } from "next";
import { Wordmark } from "@/components/Wordmark";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export const metadata: Metadata = { title: "Sign in" };

const baseHues = [345, 40, 285, 20, 200, 45, 300, 160, 25, 195, 330, 55, 5, 260, 175, 15, 230, 350];
const collageHues = [...baseHues, ...baseHues.slice().reverse(), ...baseHues];

export default function SignInPage() {
  return (
    <main className="relative grid min-h-svh place-items-center overflow-hidden px-4 py-16">
      {/* Blurred collage — becomes public family photos once they exist. */}
      <div
        aria-hidden
        className="absolute inset-0 grid scale-110 grid-cols-4 content-center gap-2 blur-sm md:grid-cols-6"
      >
        {collageHues.map((h, i) => (
          <div
            key={i}
            className="rounded-tile aspect-video"
            style={{
              background: `linear-gradient(135deg, hsl(${h} 50% 30%), hsl(${(h + 330) % 360} 45% 10%))`,
            }}
          />
        ))}
      </div>
      <div aria-hidden className="bg-bg/75 absolute inset-0" />

      <div className="relative w-full max-w-md rounded-lg bg-black/75 p-8 shadow-2xl md:p-12">
        <Wordmark size="md" />
        <h1 className="mt-8 text-3xl font-bold">Sign in</h1>
        <p className="text-text-muted mt-2 text-sm">
          Eventflix is invite-only. Use the email your invite was sent to.
        </p>
        <form className="mt-6 flex flex-col gap-4" aria-describedby="phase-note">
          <Input label="Email" type="email" name="email" autoComplete="email" placeholder="you@example.com" />
          <Input
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            minLength={10}
          />
          <label className="text-text-muted flex items-center gap-2 text-sm">
            <input type="checkbox" name="remember" className="size-4 accent-[#c9184a]" defaultChecked />
            Remember me for 30 days
          </label>
          <Button type="button" size="lg" disabled className="mt-2 w-full">
            Sign in
          </Button>
          <p id="phase-note" className="text-text-muted text-center text-xs">
            Accounts open in Phase 1 (EF-101 to EF-104).
          </p>
        </form>
      </div>
    </main>
  );
}
