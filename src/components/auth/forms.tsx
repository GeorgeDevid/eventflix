"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  acceptInviteAction,
  createInviteAction,
  forgotPasswordAction,
  resetPasswordAction,
  signInAction,
  type FormState,
} from "@/server/auth/actions";

function Submit({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" disabled={pending} className="mt-2 w-full">
      {pending ? "Please wait…" : children}
    </Button>
  );
}

function Alert({ state }: { state: FormState }) {
  if (state.error)
    return (
      <p role="alert" className="rounded border-l-4 border-l-danger bg-surface-raised px-3 py-2 text-sm">
        {state.error}
      </p>
    );
  if (state.message)
    return (
      <div role="status" className="rounded border-l-4 border-l-success bg-surface-raised px-3 py-2 text-sm">
        <p>{state.message}</p>
        {state.link ? (
          <input
            readOnly
            value={state.link}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Invite link"
            className="mt-2 w-full rounded bg-bg px-2 py-1.5 font-mono text-xs text-accent"
          />
        ) : null}
      </div>
    );
  return null;
}

const initial: FormState = {};

export function SignInForm({ next, notice }: { next?: string; notice?: string }) {
  const [state, action] = useActionState(signInAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      {notice && !state.error ? <Alert state={{ message: notice }} /> : null}
      <Alert state={state} />
      <input type="hidden" name="next" value={next ?? "/"} />
      <Input
        label="Email"
        type="email"
        name="email"
        autoComplete="email"
        required
        placeholder="you@example.com"
        defaultValue={state.email}
        key={state.email ?? "empty"}
      />
      <Input label="Password" type="password" name="password" autoComplete="current-password" required />
      <label className="flex items-center gap-2 text-sm text-text-muted">
        <input type="checkbox" name="remember" className="size-4 accent-[#c9184a]" defaultChecked />
        Remember me for 30 days
      </label>
      <Submit>Sign in</Submit>
      <Link href="/forgot-password" className="text-center text-sm text-text-muted underline hover:text-text">
        Forgot your password?
      </Link>
    </form>
  );
}

export function AcceptInviteForm({ token, email }: { token: string; email: string }) {
  const [state, action] = useActionState(acceptInviteAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Alert state={state} />
      <input type="hidden" name="token" value={token} />
      <Input label="Email" type="email" value={email} readOnly disabled />
      <Input label="Your name" name="name" autoComplete="name" required hint="Shown on your albums." />
      <Input
        label="Password"
        type="password"
        name="password"
        autoComplete="new-password"
        minLength={10}
        required
        hint="At least 10 characters."
      />
      <Input
        label="Password again"
        type="password"
        name="confirm"
        autoComplete="new-password"
        minLength={10}
        required
      />
      <Submit>Create my account</Submit>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(forgotPasswordAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Alert state={state} />
      <Input label="Email" type="email" name="email" autoComplete="email" required />
      <Submit>Send reset link</Submit>
      <Link href="/sign-in" className="text-center text-sm text-text-muted underline hover:text-text">
        Back to sign in
      </Link>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Alert state={state} />
      <input type="hidden" name="token" value={token} />
      <Input
        label="New password"
        type="password"
        name="password"
        autoComplete="new-password"
        minLength={10}
        required
        hint="At least 10 characters."
      />
      <Input
        label="New password again"
        type="password"
        name="confirm"
        autoComplete="new-password"
        minLength={10}
        required
      />
      <Submit>Save new password</Submit>
    </form>
  );
}

export function InviteForm({ canInviteAdmins }: { canInviteAdmins: boolean }) {
  const [state, action] = useActionState(createInviteAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Alert state={state} />
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <Input label="Email" type="email" name="email" required placeholder="cousin@example.com" />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="invite-role" className="text-sm font-medium">
            Role
          </label>
          <select
            id="invite-role"
            name="role"
            defaultValue="MEMBER"
            className="h-12 rounded border border-white/10 bg-surface-raised px-3 text-base"
          >
            <option value="MEMBER">Member — uploads and watches</option>
            <option value="VIEWER">Viewer — watches only</option>
            {canInviteAdmins ? <option value="ADMIN">Family admin</option> : null}
          </select>
        </div>
      </div>
      <Submit>Send invite</Submit>
    </form>
  );
}
