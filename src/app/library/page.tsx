import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NavBar } from "@/components/browse/NavBar";
import { LibraryView } from "@/components/library/LibraryView";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { requireUser } from "@/server/auth/session";
import { backend } from "@/server/backend";
import { loadLibrary, type LibraryType } from "@/server/library";

export const metadata: Metadata = { title: "Library" };

const filters = [
  { key: "all", label: "All", type: undefined },
  { key: "photos", label: "Photos", type: "PHOTO" },
  { key: "videos", label: "Videos", type: "VIDEO" },
] as const;

async function Library({ searchParams }: { searchParams: PageProps<"/library">["searchParams"] }) {
  const show = (await searchParams).show;
  const active = filters.find((f) => f.key === show) ?? filters[0];
  const user = await requireUser();
  const type: LibraryType = active.type;
  const first = await loadLibrary(backend(), user, type, null);

  return (
    <div className="space-y-6">
      <nav aria-label="Show" className="flex gap-2">
        {filters.map((f) => (
          <Link
            key={f.key}
            href={f.key === "all" ? "/library" : `/library?show=${f.key}`}
            aria-current={f === active ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-1.5 text-sm",
              f === active ? "bg-text text-bg" : "bg-surface text-text-muted hover:text-text",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      <LibraryView key={active.key} type={type} initial={first.items} initialCursor={first.cursor} />
    </div>
  );
}

export default function LibraryPage(props: PageProps<"/library">) {
  return (
    <>
      <NavBar />
      <main className="mx-auto w-full max-w-7xl px-4 pt-28 pb-16 md:px-8">
        <h1 className="mb-1 text-3xl font-bold">Library</h1>
        <p className="mb-6 text-text-muted">Every photo and video you can see, newest first.</p>
        <Suspense fallback={<RowSkeleton tiles={5} />}>
          <Library searchParams={props.searchParams} />
        </Suspense>
      </main>
    </>
  );
}
