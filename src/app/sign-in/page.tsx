import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignInForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Sign in" };

async function Form({ searchParams }: { searchParams: PageProps<"/sign-in">["searchParams"] }) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const notice = sp.reset === "1" ? "Password changed. Sign in with your new password." : undefined;
  return <SignInForm next={next} notice={notice} />;
}

export default function SignInPage(props: PageProps<"/sign-in">) {
  return (
    <AuthShell title="Sign in" intro="Eventflix is invite-only. Use the email your invite was sent to.">
      <Suspense fallback={<SignInForm />}>
        <Form searchParams={props.searchParams} />
      </Suspense>
    </AuthShell>
  );
}
