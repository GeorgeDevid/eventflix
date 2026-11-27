"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { backend } from "../backend";
import { inviteEmail, resetEmail, sendEmail } from "../email";
import {
  acceptInvite,
  AuthError,
  type Role,
  authenticate,
  createInvite,
  requestPasswordReset,
  resetPassword,
} from "./core";
import { clientInfo, endSession, requireUser, startSession } from "./session";

export type FormState = { error?: string; message?: string; link?: string; email?: string };

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

function safeNext(value: string) {
  return value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export async function signInAction(_: FormState, fd: FormData): Promise<FormState> {
  const { ip } = await clientInfo();
  try {
    const user = await authenticate(backend(), text(fd, "email"), text(fd, "password"), ip);
    await startSession(user.id, fd.get("remember") === "on");
  } catch (err) {
    // Hand the email back so the form can refill it after React resets the form.
    if (err instanceof AuthError) return { error: err.message, email: text(fd, "email") };
    throw err;
  }
  redirect(safeNext(text(fd, "next")));
}

export async function signOutAction() {
  await endSession();
  redirect("/sign-in");
}

export async function acceptInviteAction(_: FormState, fd: FormData): Promise<FormState> {
  if (text(fd, "password") !== text(fd, "confirm")) return { error: "The two passwords don't match." };
  try {
    const user = await acceptInvite(backend(), text(fd, "token"), text(fd, "name"), text(fd, "password"));
    await startSession(user.id, true);
  } catch (err) {
    if (err instanceof AuthError) return { error: err.message };
    throw err;
  }
  redirect("/");
}

export async function forgotPasswordAction(_: FormState, fd: FormData): Promise<FormState> {
  const email = text(fd, "email");
  const token = await requestPasswordReset(backend(), email);
  if (token) {
    const { origin } = await clientInfo();
    await sendEmail(resetEmail(email, `${origin}/reset-password/${token}`));
  }
  // Same answer whether or not the account exists.
  return {
    message: "If that email has an Eventflix account, a reset link is on its way. It works for 1 hour.",
  };
}

export async function resetPasswordAction(_: FormState, fd: FormData): Promise<FormState> {
  if (text(fd, "password") !== text(fd, "confirm")) return { error: "The two passwords don't match." };
  try {
    await resetPassword(backend(), text(fd, "token"), text(fd, "password"));
  } catch (err) {
    if (err instanceof AuthError) return { error: err.message };
    throw err;
  }
  redirect("/sign-in?reset=1");
}

const ROLES: Role[] = ["ADMIN", "MEMBER", "VIEWER"];

export async function createInviteAction(_: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const role = text(fd, "role") as Role;
  if (!ROLES.includes(role)) return { error: "Pick a role." };
  try {
    const email = text(fd, "email");
    const { token } = await createInvite(backend(), me, email, role);
    const { origin } = await clientInfo();
    const link = `${origin}/invite/${token}`;
    const sent = await sendEmail(inviteEmail(email.trim(), me.name, link));
    revalidatePath("/admin/people");
    return {
      message: sent
        ? `Invite emailed to ${email.trim()}.`
        : `Invite created. Email isn't set up yet, so share this link with them:`,
      link: sent ? undefined : link,
    };
  } catch (err) {
    if (err instanceof AuthError) return { error: err.message };
    throw err;
  }
}
