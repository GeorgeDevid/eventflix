"use server";

import { requireUser } from "./auth/session";
import { backend } from "./backend";
import { loadLibrary, type LibraryType } from "./library";

export async function loadMoreLibrary(type: LibraryType, cursor: string) {
  const user = await requireUser();
  return loadLibrary(backend(), user, type, cursor);
}
