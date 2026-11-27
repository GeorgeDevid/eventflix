import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { AcceptInviteForm } from "@/components/auth/forms";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { findOpenInvite } from "@/server/auth/core";
import { backend } from "@/server/backend";

export const metadata: Metadata = { title: "Accept invite" };

async function Invite({ params }: { params: PageProps<"/invite/[token]">["params"] }) {
  const { token } = await params;
  await connection();
  const invite = await findOpenInvite(backend(), token);
  if (!invite) {
    return (
      <p className="text-text-muted">
        This invite has been used or has expired. Ask George for a new invite, or{" "}
        <Link href="/sign-in" className="underline">
          sign in
        </Link>{" "}
        if you already have an account.
      </p>
    );
  }
  return <AcceptInviteForm token={token} email={invite.email} />;
}

export default function InvitePage(props: PageProps<"/invite/[token]">) {
  return (
    <AuthShell
      title="Welcome to Eventflix"
      intro="Choose your name and a password to finish setting up your account."
    >
      <Suspense fallback={<RowSkeleton tiles={1} />}>
        <Invite params={props.params} />
      </Suspense>
    </AuthShell>
  );
}
