import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { ResetPasswordForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Choose a new password" };

async function Form({ params }: { params: PageProps<"/reset-password/[token]">["params"] }) {
  const { token } = await params;
  return <ResetPasswordForm token={token} />;
}

export default function ResetPasswordPage(props: PageProps<"/reset-password/[token]">) {
  return (
    <AuthShell title="Choose a new password" intro="You'll be signed out of other devices.">
      <Suspense>
        <Form params={props.params} />
      </Suspense>
    </AuthShell>
  );
}
