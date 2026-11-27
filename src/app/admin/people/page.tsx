import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { InviteForm } from "@/components/auth/forms";
import { NavBar } from "@/components/browse/NavBar";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "People and invites" };

const roleLabel = { OWNER: "Owner", ADMIN: "Family admin", MEMBER: "Member", VIEWER: "Viewer" } as const;
const fmt = (d: Date | null) =>
  d
    ? d.toLocaleDateString("en-CA", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "America/Toronto",
      })
    : "—";

async function People() {
  const me = await requireUser();
  if (me.role !== "OWNER" && me.role !== "ADMIN") notFound();
  const now = new Date();
  const [users, invites] = await Promise.all([
    db().user.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        lastLoginAt: true,
        passwordHash: true,
      },
    }),
    db().invite.findMany({
      where: { acceptedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
      select: { id: true, email: true, role: true, expiresAt: true },
    }),
  ]);

  return (
    <div className="space-y-10">
      <h1 className="text-3xl font-bold">People and invites</h1>
      <section className="max-w-2xl space-y-4 rounded-lg bg-surface p-6">
        <h2 className="text-xl font-semibold">Invite someone</h2>
        <p className="text-sm text-text-muted">They get a link that works once and expires in 7 days.</p>
        <InviteForm canInviteAdmins={me.role === "OWNER"} />
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Pending invites ({invites.length})</h2>
        {invites.length === 0 ? (
          <p className="text-sm text-text-muted">No open invites.</p>
        ) : (
          <ul className="divide-y divide-white/10 rounded-lg bg-surface">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
                <span>{i.email}</span>
                <span className="text-text-muted">
                  {roleLabel[i.role]} · expires {fmt(i.expiresAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">People ({users.length})</h2>
        <div className="overflow-x-auto rounded-lg bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="text-text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Last sign-in</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    {u.name}
                    {u.status === "DISABLED" ? (
                      <span className="ml-2 text-xs text-danger">disabled</span>
                    ) : null}
                    {!u.passwordHash ? (
                      <span className="ml-2 text-xs text-text-muted">not set up</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-text-muted">{u.email}</td>
                  <td className="px-4 py-3">{roleLabel[u.role]}</td>
                  <td className="px-4 py-3 text-text-muted">{fmt(u.lastLoginAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default function PeoplePage() {
  return (
    <>
      <NavBar />
      <main className="mx-auto w-full max-w-5xl px-4 pt-28 pb-16 md:px-8">
        <Suspense fallback={<RowSkeleton tiles={3} />}>
          <People />
        </Suspense>
      </main>
    </>
  );
}
