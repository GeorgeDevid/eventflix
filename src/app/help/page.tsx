import type { Metadata } from "next";
import Link from "next/link";
import { NavBar } from "@/components/browse/NavBar";

export const metadata: Metadata = { title: "How Eventflix works" };

const steps: { title: string; body: React.ReactNode }[] = [
  {
    title: "Your account",
    body: (
      <>
        George sends you a link. Open it, choose a password, and you&apos;re in. Forgot it? Use &ldquo;Forgot
        your password?&rdquo; on the sign-in page. Change your name, photo or password under{" "}
        <Link href="/profile" className="underline">
          My profile
        </Link>
        .
      </>
    ),
  },
  {
    title: "Watching",
    body: (
      <>
        The home page shows every Public album, grouped by event. Tap one to open it, tap a photo to see it
        full screen, then swipe or use the arrow keys. Videos remember where you stopped and show up under
        &ldquo;Continue watching&rdquo;. Looking for something? Use{" "}
        <Link href="/search" className="underline">
          Search
        </Link>
        .
      </>
    ),
  },
  {
    title: "Adding your photos and videos",
    body: (
      <>
        Go to{" "}
        <Link href="/my" className="underline">
          My Eventflix
        </Link>
        , pick the event and function, give the album a title, and create it. Then drop in photos and videos,
        or choose a whole folder. Big videos keep going if the connection drops: press Retry and it continues
        where it stopped. Photos already in the album are skipped automatically.
      </>
    ),
  },
  {
    title: "Public or Private",
    body: (
      <>
        Every new album starts <strong>Private</strong>: only you can see it. When you&apos;re happy with it,
        flip the switch to <strong>Public</strong> and the whole family sees it on the home page. You can
        switch back at any time. Not even admins can open your Private albums.
      </>
    ),
  },
  {
    title: "Fixing things",
    body: (
      <>
        On your album, &ldquo;Edit details&rdquo; changes the title and description. Delete single photos with
        the bin icon, or pick the cover from the full-screen viewer. &ldquo;Move to Trash&rdquo; hides the
        whole album; restore it from My Eventflix within 30 days.
      </>
    ),
  },
  {
    title: "Your photos stay private",
    body: (
      <>
        Location data is removed from the copies people see; your originals are stored safely and never shown
        publicly. Only signed-in family can see anything here.
      </>
    ),
  },
];

export default function HelpPage() {
  return (
    <>
      <NavBar />
      <main className="mx-auto w-full max-w-2xl px-4 pt-28 pb-16 md:px-8">
        <h1 className="text-3xl font-bold">How Eventflix works</h1>
        <p className="mt-2 text-text-muted">
          Our family&apos;s home for wedding and function photos and videos.
        </p>
        <ol className="mt-8 space-y-6">
          {steps.map((s, i) => (
            <li key={s.title} className="rounded-lg bg-surface p-5">
              <h2 className="flex items-center gap-3 text-lg font-semibold">
                <span className="grid size-7 place-items-center rounded-full bg-primary text-sm">
                  {i + 1}
                </span>
                {s.title}
              </h2>
              <p className="mt-2 text-text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </main>
    </>
  );
}
