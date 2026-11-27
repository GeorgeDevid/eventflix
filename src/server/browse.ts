import "server-only";
import { api } from "../../convex/_generated/api";
import type { Viewer } from "@/lib/access";
import type { DemoAlbum } from "@/lib/demo-data";
import { hueFor } from "@/lib/hue";
import type { Backend } from "./backend";
import { viewUrl } from "./media-urls";

const dayFmt = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

export function eventDates(start: number | null, end: number | null) {
  if (!start) return null;
  if (!end || end === start) return dayFmt(start);
  const a = new Date(start);
  const b = new Date(end);
  const sameMonth = a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth();
  return sameMonth ? `${a.getUTCDate()}–${dayFmt(end)}` : `${dayFmt(start)} – ${dayFmt(end)}`;
}

type Card = {
  id: string;
  title: string;
  eventTitle: string;
  functionName: string;
  owner: string;
  itemCount: number;
  videoCount: number;
  visibility: "PUBLIC" | "PRIVATE";
  isNew: boolean;
  coverKey: string | null;
};

/** Signs each cover once per request. */
function signer() {
  const urls = new Map<string, Promise<string>>();
  return (key: string | null) => {
    if (!key) return Promise.resolve(null);
    if (!urls.has(key)) urls.set(key, viewUrl(key));
    return urls.get(key)!;
  };
}

async function toTile(
  c: Card,
  sign: ReturnType<typeof signer>,
  extra: Partial<DemoAlbum> = {},
): Promise<DemoAlbum> {
  return {
    id: c.id,
    title: c.title,
    eventTitle: c.eventTitle,
    functionName: c.functionName || c.eventTitle,
    owner: c.owner,
    itemCount: c.itemCount,
    videoCount: c.videoCount,
    visibility: c.visibility,
    hue: hueFor(c.id),
    isNew: c.isNew,
    coverUrl: await sign(c.coverKey),
    href: `/albums/${c.id}`,
    ...extra,
  };
}

/** Home page data with signed image links (EF-201, EF-202, EF-207). Convex has already applied access rules. */
export async function getHome(be: Backend, viewer: Viewer, now = new Date()) {
  const [home, watching] = await Promise.all([
    be.query(api.browse.home, { viewerId: viewer.id, now: now.getTime() }),
    be.query(api.watch.continueWatching, { viewerId: viewer.id, now: now.getTime() }),
  ]);
  const sign = signer();
  const rows = await Promise.all(
    home.rows.map(async (r) => ({
      id: r.id,
      title: r.title,
      albums: await Promise.all(r.albums.map((a) => toTile(a, sign))),
    })),
  );
  if (watching.length) {
    rows.unshift({
      id: "continue",
      title: "Continue watching",
      albums: await Promise.all(
        watching.map((w) =>
          toTile(w, sign, {
            id: `${w.id}-${w.mediaId}`,
            isNew: false,
            progress: w.progress,
            href: `/albums/${w.id}?play=${w.mediaId}`,
          }),
        ),
      ),
    });
  }
  const hero = home.hero
    ? {
        ...home.hero,
        dates: eventDates(home.hero.startDate, home.hero.endDate),
        imageUrl: await sign(home.hero.imageKey),
      }
    : null;
  return { hero, rows, totalVisible: home.totalVisible };
}

/** EF-208: albums and events matching every word, among those the viewer may see. */
export async function searchAll(be: Backend, viewer: Viewer, q: string, now = new Date()) {
  const res = await be.query(api.browse.search, {
    viewerId: viewer.id,
    q: q.slice(0, 200),
    now: now.getTime(),
  });
  const sign = signer();
  return { albums: await Promise.all(res.albums.map((a) => toTile(a, sign))), events: res.events };
}
