"use server";

import { revalidatePath } from "next/cache";
import { NotFoundError, type Role } from "@/lib/access";
import { AlbumError, AuthError } from "@/lib/errors";
import { cancelInvite, hideAlbum, setRole, setStatus, unhideAlbum } from "./admin";
import { requireUser } from "./auth/session";
import { backend } from "./backend";

export type AdminResult = { error?: string };

async function run(fn: () => Promise<unknown>, ...paths: string[]): Promise<AdminResult> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof AuthError || err instanceof AlbumError) return { error: err.message };
    if (err instanceof NotFoundError) return { error: "That's no longer available." };
    throw err;
  }
  for (const p of paths) revalidatePath(p);
  return {};
}

export async function setRoleAction(userId: string, role: Role) {
  const me = await requireUser();
  return run(() => setRole(backend(), me, userId, role), "/admin/people");
}

export async function setStatusAction(userId: string, status: "ACTIVE" | "DISABLED") {
  const me = await requireUser();
  return run(() => setStatus(backend(), me, userId, status), "/admin/people");
}

export async function cancelInviteAction(inviteId: string) {
  const me = await requireUser();
  return run(() => cancelInvite(backend(), me, inviteId), "/admin/people");
}

export async function hideAlbumAction(albumId: string) {
  const me = await requireUser();
  return run(() => hideAlbum(backend(), me, albumId), "/", "/admin", `/albums/${albumId}`);
}

export async function unhideAlbumAction(albumId: string) {
  const me = await requireUser();
  return run(() => unhideAlbum(backend(), me, albumId), "/", "/admin", `/albums/${albumId}`);
}
