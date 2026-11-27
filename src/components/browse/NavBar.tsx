import Link from "next/link";
import { Suspense } from "react";
import { AvatarPlaceholder, UserMenu } from "./UserMenu";
import { Wordmark } from "@/components/Wordmark";
import { Button } from "@/components/ui/Button";

const links = [
  { href: "/", label: "Home" },
  { href: "/#events", label: "Events" },
  { href: "/#mine", label: "My Eventflix" },
];

export function NavBar() {
  return (
    <header className="fixed inset-x-0 top-0 z-40 bg-gradient-to-b from-black/90 to-transparent">
      <nav className="flex h-16 items-center gap-6 px-4 md:h-20 md:px-12" aria-label="Main">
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
          <button
            type="button"
            aria-label="Search"
            className="grid size-11 place-items-center rounded text-text hover:bg-white/10"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
          </button>
          <Button size="sm" disabled title="Uploads open in Phase 1" className="hidden sm:inline-flex">
            Upload
          </Button>
          <Suspense fallback={<AvatarPlaceholder />}>
            <UserMenu />
          </Suspense>
        </div>
      </nav>
    </header>
  );
}
