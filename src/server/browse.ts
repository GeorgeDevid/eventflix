import "server-only";
import { api } from "../../convex/_generated/api";
import type { Viewer } from "@/lib/access";
import type { DemoAlbum } from "@/lib/demo-data";
import { hueFor } from "@/lib/hue";
import type { Backend } from "./backend";
import { viewUrl } from "./media-urls";

const dayFmt = (ms: number) =>
  new Date(ms).toLocaleDateString("en-CA", {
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
  return sameMonth ? `${a.getUTCDate()} – ${dayFmt(end)}` : `${dayFmt(start)} – ${dayFmt(end)}`;
}

/** Home page data with signed image links (EF-201, EF-202). Convex has already applied access rules. */
export async function getHome(be: Backend, viewer: Viewer, now = new Date()) {
  const home = await be.query(api.browse.home, { viewerId: viewer.id, now: now.getTime() });
  const urls = new Map<string, string>();
  const sign = async (key: string | null) => {
    if (!key) return null;
    if (!urls.has(key)) urls.set(key, await viewUrl(key));
    return urls.get(key)!;
  };
  const rows = await Promise.all(
    home.rows.map(async (r) => ({
      id: r.id,
      title: r.title,
      albums: await Promise.all(
        r.albums.map(async (a): Promise<DemoAlbum> => ({
          id: a.id,
          title: a.title,
          eventTitle: a.eventTitle,
          functionName: a.functionName || a.eventTitle,
          owner: a.owner,
          itemCount: a.itemCount,
          videoCount: a.videoCount,
          visibility: a.visibility,
          hue: hueFor(a.id),
          isNew: a.isNew,
          coverUrl: await sign(a.coverKey),
          href: `/albums/${a.id}`,
        })),
      ),
    })),
  );
  const hero = home.hero
    ? {
        ...home.hero,
        dates: eventDates(home.hero.startDate, home.hero.endDate),
        imageUrl: await sign(home.hero.imageKey),
      }
    : null;
  return { hero, rows, totalVisible: home.totalVisible };
}
