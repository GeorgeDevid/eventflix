import "server-only";
import { api } from "../../convex/_generated/api";
import type { Viewer } from "@/lib/access";
import type { DemoAlbum } from "@/lib/demo-data";
import { hueFor } from "@/lib/hue";
import type { Backend } from "./backend";
import { eventDates } from "./browse";
import { viewUrl } from "./media-urls";

export type EventInput = {
  title: string;
  startDate?: number;
  endDate?: number;
  isFeatured: boolean;
  functions: string[];
};

const sign = (key: string | null) => (key ? viewUrl(key) : Promise.resolve(null));

export async function listEvents(be: Backend, viewer: Viewer) {
  const events = await be.query(api.events.list, { viewerId: viewer.id });
  return Promise.all(
    events.map(async (e) => ({
      ...e,
      dates: eventDates(e.startDate, e.endDate),
      coverUrl: await sign(e.coverKey),
    })),
  );
}

/** Throws NotFoundError for a missing event. */
export async function getEvent(be: Backend, viewer: Viewer, eventId: string, now = new Date()) {
  const e = await be.query(api.events.get, { viewerId: viewer.id, eventId, now: now.getTime() });
  return {
    ...e,
    dates: eventDates(e.startDate, e.endDate),
    imageUrl: await sign(e.imageKey),
    groups: await Promise.all(
      e.groups.map(async (g) => ({
        ...g,
        albums: await Promise.all(
          g.albums.map(async (a): Promise<DemoAlbum> => ({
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
    ),
  };
}

export function createEvent(be: Backend, viewer: Viewer, input: EventInput) {
  return be.mutation(api.events.create, { viewerId: viewer.id, ...input });
}

export function updateEvent(be: Backend, viewer: Viewer, eventId: string, input: EventInput) {
  return be.mutation(api.events.update, { viewerId: viewer.id, eventId, ...input });
}
