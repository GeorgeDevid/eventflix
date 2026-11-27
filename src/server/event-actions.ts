"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { NotFoundError } from "@/lib/access";
import { AlbumError } from "@/lib/errors";
import { requireUser } from "./auth/session";
import { backend } from "./backend";
import { createEvent, updateEvent, type EventInput } from "./events";

export type EventFormState = { error?: string; saved?: boolean };

/** "2026-12-30" from a date input → midnight UTC that day. Empty → undefined. */
function day(value: FormDataEntryValue | null) {
  const s = String(value ?? "").trim();
  if (!s) return undefined;
  const ms = Date.parse(`${s}T00:00:00Z`);
  if (Number.isNaN(ms)) throw new AlbumError("Use a real date.");
  return ms;
}

function readEvent(fd: FormData): EventInput {
  return {
    title: String(fd.get("title") ?? ""),
    startDate: day(fd.get("startDate")),
    endDate: day(fd.get("endDate")),
    isFeatured: fd.get("isFeatured") === "on",
    functions: String(fd.get("functions") ?? "").split("\n"),
  };
}

export async function createEventAction(_: EventFormState, fd: FormData): Promise<EventFormState> {
  const user = await requireUser();
  let id: string;
  try {
    ({ id } = await createEvent(backend(), user, readEvent(fd)));
  } catch (err) {
    if (err instanceof AlbumError) return { error: err.message };
    if (err instanceof NotFoundError) return { error: "Only George and family admins can add events." };
    throw err;
  }
  revalidatePath("/");
  revalidatePath("/events");
  redirect(`/events/${id}`);
}

export async function updateEventAction(_: EventFormState, fd: FormData): Promise<EventFormState> {
  const user = await requireUser();
  const eventId = String(fd.get("eventId") ?? "");
  try {
    await updateEvent(backend(), user, eventId, readEvent(fd));
  } catch (err) {
    if (err instanceof AlbumError) return { error: err.message };
    if (err instanceof NotFoundError) return { error: "Only George and family admins can change events." };
    throw err;
  }
  revalidatePath("/");
  revalidatePath("/events");
  revalidatePath(`/events/${eventId}`);
  revalidatePath("/my");
  return { saved: true };
}
