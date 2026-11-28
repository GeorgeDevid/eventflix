import "server-only";
import { api } from "../../convex/_generated/api";
import type { Viewer } from "@/lib/access";
import type { Backend } from "./backend";
import { viewUrl } from "./media-urls";

export type LibraryType = "PHOTO" | "VIDEO" | undefined;

export type LibraryItem = {
  id: string;
  type: "PHOTO" | "VIDEO";
  status: "READY";
  thumb: string | null;
  display: string | null;
  stream: string | null;
  durationSec: number | null;
  sortAt: number;
  caption: string;
  href: string;
};

const PAGE = 60; // read per Convex call
const WANT = 48; // keep reading until this many are visible, so hidden albums don't leave gaps

/** One screenful of the Library, with signed links. `cursor` null starts from the newest. */
export async function loadLibrary(be: Backend, viewer: Viewer, type: LibraryType, cursor: string | null) {
  const found: LibraryItem[] = [];
  let next = cursor;
  let done = false;
  for (let round = 0; round < 6 && found.length < WANT && !done; round++) {
    const res = await be.query(api.library.page, {
      viewerId: viewer.id,
      type,
      paginationOpts: { numItems: PAGE, cursor: next },
    });
    next = res.continueCursor;
    done = res.isDone;
    found.push(
      ...(await Promise.all(
        res.items.map(async (m): Promise<LibraryItem> => ({
          id: m.id,
          type: m.type,
          status: "READY",
          thumb:
            m.type === "VIDEO"
              ? m.posterKey
                ? await viewUrl(m.posterKey)
                : null
              : m.thumbKey
                ? await viewUrl(m.thumbKey)
                : null,
          display: m.type === "PHOTO" && m.displayKey ? await viewUrl(m.displayKey) : null,
          stream: m.type === "VIDEO" && m.hlsKey ? `/api/media/${m.id}/hls/master.m3u8` : null,
          durationSec: m.durationSec,
          sortAt: m.sortAt,
          caption: m.eventTitle ? `${m.albumTitle} · ${m.eventTitle}` : m.albumTitle,
          href: `/albums/${m.albumId}`,
        })),
      )),
    );
  }
  return { items: found, cursor: done ? null : next };
}
