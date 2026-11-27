import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { UnhideButton } from "@/components/admin/AdminControls";
import { NavBar } from "@/components/browse/NavBar";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { NotFoundError } from "@/lib/access";
import { adminOverview } from "@/server/admin";
import { requireUser } from "@/server/auth/session";
import { backend } from "@/server/backend";

export const metadata: Metadata = { title: "Admin overview" };

// S3 Standard list price in us-east-2 per GB-month; an estimate, not a bill.
const USD_PER_GB_MONTH = 0.023;

function size(bytes: number) {
  if (bytes >= 1024 ** 4) return `${(bytes / 1024 ** 4).toFixed(2)} TB`;
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

const when = (ms: number) =>
  new Date(ms).toLocaleString("en-CA", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Toronto",
  });

const actionLabel: Record<string, string> = {
  "invite.created": "invited someone",
  "invite.accepted": "joined",
  "invite.cancelled": "cancelled an invite",
  "album.visibility.changed": "changed an album's visibility",
  "album.trashed": "moved an album to Trash",
  "album.restored": "restored an album",
  "album.hidden": "hid an album",
  "album.unhidden": "unhid an album",
  "media.deleted": "deleted a photo or video",
  "event.created": "created an event",
  "event.updated": "edited an event",
  "user.role.changed": "changed someone's role",
  "user.disabled": "disabled an account",
  "user.enabled": "enabled an account",
  "password.changed": "changed their password",
};

async function Overview() {
  const me = await requireUser();
  let data;
  try {
    data = await adminOverview(backend(), me);
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
  const gb = data.total.bytes / 1024 ** 3;

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold">Admin overview</h1>
        <Link href="/admin/people" className="text-sm text-text-muted hover:text-text">
          People and invites →
        </Link>
      </header>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Storage</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ["Originals stored", size(data.total.bytes)],
            ["Photos and videos", data.total.items.toLocaleString()],
            ["Albums", data.total.albums.toLocaleString()],
            ["Storage cost, about", `$${(gb * USD_PER_GB_MONTH).toFixed(2)} / month`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-surface p-4">
              <p className="text-xs text-text-muted">{label}</p>
              <p className="mt-1 text-2xl font-semibold">{value}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-text-muted">
          Estimate for originals at the S3 Standard list price (${USD_PER_GB_MONTH} per GB a month).
          Thumbnails, streaming copies and data transfer add a little; older files moving to cheaper storage
          take some off.
          {data.total.trashedBytes ? ` ${size(data.total.trashedBytes)} of it is in Trash.` : ""}
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {(
            [
              ["By event", data.byEvent],
              ["By person", data.byPerson],
            ] as const
          ).map(([label, rows]) => (
            <div key={label} className="rounded-lg bg-surface p-4">
              <h3 className="mb-2 font-semibold">{label}</h3>
              {rows.length === 0 ? (
                <p className="text-sm text-text-muted">Nothing uploaded yet.</p>
              ) : (
                <ul className="divide-y divide-white/10 text-sm">
                  {rows.map((r) => (
                    <li key={r.id} className="flex justify-between gap-3 py-2">
                      <span className="truncate">{r.name}</span>
                      <span className="shrink-0 text-text-muted">
                        {size(r.bytes)} · {r.items} items
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Hidden albums ({data.hidden.length})</h2>
        {data.hidden.length === 0 ? (
          <p className="text-sm text-text-muted">
            None. Admins can hide a Public album from its page; nothing is deleted.
          </p>
        ) : (
          <ul className="divide-y divide-white/10 rounded-lg bg-surface">
            {data.hidden.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>
                  {h.title} <span className="text-text-muted">by {h.owner}</span>
                  <span className="block text-xs text-text-muted">
                    Hidden {when(h.hiddenAt)}
                    {h.hiddenBy ? ` by ${h.hiddenBy}` : ""}
                  </span>
                </span>
                <UnhideButton albumId={h.id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Recent activity</h2>
        {data.audits.length === 0 ? (
          <p className="text-sm text-text-muted">Nothing yet.</p>
        ) : (
          <ol className="divide-y divide-white/10 rounded-lg bg-surface text-sm">
            {data.audits.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                <span>
                  <span className="font-medium">{a.actor}</span> {actionLabel[a.action] ?? a.action}
                  {a.target ? <span className="text-text-muted"> · {a.target}</span> : null}
                </span>
                <time className="text-text-muted">{when(a.at)}</time>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export default function AdminPage() {
  return (
    <>
      <NavBar />
      <main className="mx-auto w-full max-w-5xl px-4 pt-28 pb-16 md:px-8">
        <Suspense fallback={<RowSkeleton tiles={4} />}>
          <Overview />
        </Suspense>
      </main>
    </>
  );
}
