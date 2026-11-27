import type { Metadata } from "next";
import { Suspense } from "react";
import { NavBar } from "@/components/browse/NavBar";
import { AvatarForm, NameForm, PasswordForm } from "@/components/profile/ProfileForms";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { requireUser } from "@/server/auth/session";
import { viewUrl } from "@/server/media-urls";

export const metadata: Metadata = { title: "My profile" };

const roleLabel = { OWNER: "Owner", ADMIN: "Family admin", MEMBER: "Member", VIEWER: "Viewer" } as const;

async function Profile() {
  const me = await requireUser();
  const photoUrl = me.avatarKey ? await viewUrl(me.avatarKey) : null;
  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold">My profile</h1>
        <p className="mt-1 text-text-muted">
          {me.email} · {roleLabel[me.role]}
        </p>
      </header>
      <section className="space-y-4 rounded-lg bg-surface p-6">
        <h2 className="text-xl font-semibold">Photo</h2>
        <AvatarForm photoUrl={photoUrl} initial={me.name.slice(0, 1).toUpperCase()} />
      </section>
      <section className="space-y-4 rounded-lg bg-surface p-6">
        <h2 className="text-xl font-semibold">Name</h2>
        <NameForm name={me.name} />
      </section>
      <section className="space-y-4 rounded-lg bg-surface p-6">
        <h2 className="text-xl font-semibold">Password</h2>
        <PasswordForm />
      </section>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <>
      <NavBar />
      <main className="mx-auto w-full max-w-2xl px-4 pt-28 pb-16 md:px-8">
        <Suspense fallback={<RowSkeleton tiles={2} />}>
          <Profile />
        </Suspense>
      </main>
    </>
  );
}
