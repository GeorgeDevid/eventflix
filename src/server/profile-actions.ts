"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { avatarKey } from "@/lib/media";
import { AuthError, changePassword, setAvatarKey, updateName } from "./auth/core";
import { requireUser, SESSION_COOKIE } from "./auth/session";
import { backend } from "./backend";
import { makeAvatar } from "./photo";
import { deleteObject, putObjectBuffer } from "./s3";

export type ProfileFormState = { error?: string; message?: string };

const MAX_AVATAR_BYTES = 4 * 1024 * 1024; // the browser shrinks photos first; this is the backstop

export async function updateNameAction(_: ProfileFormState, fd: FormData): Promise<ProfileFormState> {
  const me = await requireUser();
  try {
    await updateName(backend(), me, String(fd.get("name") ?? ""));
  } catch (err) {
    if (err instanceof AuthError) return { error: err.message };
    throw err;
  }
  revalidatePath("/", "layout");
  return { message: "Name saved." };
}

export async function uploadAvatarAction(_: ProfileFormState, fd: FormData): Promise<ProfileFormState> {
  const me = await requireUser();
  const file = fd.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo first." };
  if (file.size > MAX_AVATAR_BYTES) return { error: "That photo is too large. Try a smaller one." };
  let image: Buffer;
  try {
    image = await makeAvatar(Buffer.from(await file.arrayBuffer()), file.type);
  } catch {
    return { error: "That file isn't a photo we can read. Try a JPG or PNG." };
  }
  const key = avatarKey(me.id, Date.now());
  await putObjectBuffer(key, image, "image/webp");
  const previous = await setAvatarKey(backend(), me, key);
  if (previous && previous !== key) await deleteObject(previous).catch(() => {});
  revalidatePath("/", "layout");
  return { message: "Photo updated." };
}

export async function removeAvatarAction(): Promise<ProfileFormState> {
  const me = await requireUser();
  const previous = await setAvatarKey(backend(), me, null);
  if (previous) await deleteObject(previous).catch(() => {});
  revalidatePath("/", "layout");
  return { message: "Photo removed." };
}

export async function changePasswordAction(_: ProfileFormState, fd: FormData): Promise<ProfileFormState> {
  const me = await requireUser();
  const next = String(fd.get("password") ?? "");
  if (next !== String(fd.get("confirm") ?? "")) return { error: "The new passwords don't match." };
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  try {
    await changePassword(backend(), me, String(fd.get("current") ?? ""), next, token);
  } catch (err) {
    if (err instanceof AuthError) return { error: err.message };
    throw err;
  }
  return { message: "Password changed. Other devices have been signed out." };
}
