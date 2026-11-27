"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { NotFoundError } from "@/lib/access";
import {
  AlbumError,
  createAlbum,
  deleteMediaItem,
  renameAlbum,
  restoreAlbum,
  setAlbumCover,
  setVisibility,
  trashAlbum,
} from "./albums";
import { requireUser } from "./auth/session";
import { backend } from "./backend";
import { deleteMediaObjects } from "./s3";

export type AlbumFormState = { error?: string; saved?: boolean };

export async function createAlbumAction(_: AlbumFormState, fd: FormData): Promise<AlbumFormState> {
  const user = await requireUser();
  let id: string;
  try {
    ({ id } = await createAlbum(backend(), user, {
      eventId: String(fd.get("eventId") ?? ""),
      functionId: String(fd.get("functionId") ?? "") || null,
      title: String(fd.get("title") ?? ""),
      description: String(fd.get("description") ?? ""),
    }));
  } catch (err) {
    if (err instanceof AlbumError) return { error: err.message };
    if (err instanceof NotFoundError) return { error: "Viewers can't create albums." };
    throw err;
  }
  redirect(`/albums/${id}`);
}

export async function setVisibilityAction(albumId: string, visibility: "PUBLIC" | "PRIVATE") {
  const user = await requireUser();
  await setVisibility(backend(), user, albumId, visibility);
  revalidatePath(`/albums/${albumId}`);
  revalidatePath("/my");
  revalidatePath("/");
}

export async function trashAlbumAction(albumId: string) {
  const user = await requireUser();
  await trashAlbum(backend(), user, albumId);
  revalidatePath("/my");
  redirect("/my");
}

export async function restoreAlbumAction(albumId: string) {
  const user = await requireUser();
  await restoreAlbum(backend(), user, albumId);
  revalidatePath("/my");
}

export async function editAlbumAction(_: AlbumFormState, fd: FormData): Promise<AlbumFormState> {
  const user = await requireUser();
  const albumId = String(fd.get("albumId") ?? "");
  try {
    await renameAlbum(
      backend(),
      user,
      albumId,
      String(fd.get("title") ?? ""),
      String(fd.get("description") ?? ""),
    );
  } catch (err) {
    if (err instanceof AlbumError) return { error: err.message };
    throw err;
  }
  revalidatePath(`/albums/${albumId}`);
  revalidatePath("/my");
  revalidatePath("/");
  return { saved: true };
}

export async function deleteMediaAction(albumId: string, mediaId: string) {
  const user = await requireUser();
  await deleteMediaItem(backend(), user, mediaId, deleteMediaObjects);
  revalidatePath(`/albums/${albumId}`);
  revalidatePath("/my");
  revalidatePath("/");
}

export async function setCoverAction(albumId: string, mediaId: string): Promise<AlbumFormState> {
  const user = await requireUser();
  try {
    await setAlbumCover(backend(), user, mediaId);
  } catch (err) {
    if (err instanceof AlbumError) return { error: err.message };
    throw err;
  }
  revalidatePath(`/albums/${albumId}`);
  revalidatePath("/my");
  revalidatePath("/");
  return { saved: true };
}
