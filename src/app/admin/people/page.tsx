import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { InviteForm } from "@/components/auth/forms";
import { NavBar } from "@/components/browse/NavBar";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { CancelInviteButton, PersonControls } from "@/components/admin/AdminControls";
import { listPeople } from "@/server/auth/core";
import { requireUser } from "@/server/auth/session";
import { backend } from "@/server/backend";

export const metadata: Metadata = { title: "People and invites" };

const roleLabel = { OWNER: "Owner", ADMIN: "Family admin", MEMBER: "Member", VIEWER: "Viewer" } as const;
const fmt = (d: number | null) =>
  d
    ? new Date(d).toLocaleDateString("en-CA", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "America/Toronto",
      })
    : "—";

async function People() {
  const me = await requireUser();
  if (me.role !== "OWNER" && me.role !== "ADMIN") notFound();
  const { users, invites } = await listPeople(backend(), me);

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
                <span className="flex items-center gap-3 text-text-muted">
                  {roleLabel[i.role]} · expires {fmt(i.expiresAt)}
                  {me.role === "OWNER" || i.role !== "ADMIN" ? <CancelInviteButton inviteId={i.id} /> : null}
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
                <th className="px-4 py-3 font-medium">
                  <span className="sr-only">Manage</span>
                </th>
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
                    {!u.hasPassword ? <span className="ml-2 text-xs text-text-muted">not set up</span> : null}
                  </td>
                  <td className="px-4 py-3 text-text-muted">{u.email}</td>
                  <td className="px-4 py-3">{roleLabel[u.role]}</td>
                  <td className="px-4 py-3 text-text-muted">{fmt(u.lastLoginAt)}</td>
                  <td className="px-4 py-3">
                    {u.id !== me.id && u.role !== "OWNER" && (me.role === "OWNER" || u.role !== "ADMIN") ? (
                      <PersonControls
                        userId={u.id}
                        name={u.name}
                        role={u.role}
                        status={u.status}
                        roles={me.role === "OWNER" ? ["ADMIN", "MEMBER", "VIEWER"] : ["MEMBER", "VIEWER"]}
                      />
                    ) : null}
                  </td>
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
