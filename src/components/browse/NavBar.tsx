import Link from "next/link";
import { Suspense } from "react";
import { AvatarPlaceholder, UserMenu } from "./UserMenu";
import { Wordmark } from "@/components/Wordmark";
import { buttonClasses } from "@/components/ui/Button";

const links = [
  { href: "/", label: "Home" },
  { href: "/events", label: "Events" },
  { href: "/library", label: "Library" },
  { href: "/my", label: "My Eventflix" },
];

const icon = {
  "/": "M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  "/events": "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z",
  "/search": "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-3.5-3.5",
  "/library": "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  "/my": "M4 6h16M4 12h16M4 18h10",
} as const;

/** EF-209: on phones the top links move to a bottom tab bar, within thumb reach. */
function TabBar() {
  const tabs = [
    { href: "/", label: "Home" },
    { href: "/events", label: "Events" },
    { href: "/library", label: "Library" },
    { href: "/search", label: "Search" },
    { href: "/my", label: "Mine" },
  ] as const;
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="grid grid-cols-5">
        {tabs.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              className="flex flex-col items-center gap-1 py-2 text-[11px] text-text-muted hover:text-text focus-visible:text-text"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-[1.8]">
                <path d={icon[t.href]} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function NavBar() {
  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 bg-gradient-to-b from-black/90 to-transparent">
        <nav className="flex h-16 items-center gap-6 px-4 md:h-20 md:px-12" aria-label="Top">
          <Link href="/" className="shrink-0">
            <Wordmark size="sm" />
          </Link>
          <ul className="hidden gap-5 text-sm text-text-muted md:flex">
            {links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="transition-colors hover:text-text">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="ml-auto flex items-center gap-3">
            <Link
              href="/search"
              aria-label="Search"
              className="grid size-11 place-items-center rounded text-text hover:bg-white/10"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" strokeLinecap="round" />
              </svg>
            </Link>
            <Link href="/my" className={buttonClasses("primary", "sm", "hidden sm:inline-flex")}>
              Upload
            </Link>
            <Suspense fallback={<AvatarPlaceholder />}>
              <UserMenu />
            </Suspense>
          </div>
        </nav>
      </header>
      <TabBar />
    </>
  );
}
