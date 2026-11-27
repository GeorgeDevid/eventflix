import "server-only";
import { api } from "../../convex/_generated/api";
import type { Viewer } from "@/lib/access";
import type { Backend } from "./backend";

export function saveProgress(
  be: Backend,
  viewer: Viewer,
  mediaId: string,
  positionSec: number,
  durationSec: number,
  now = new Date(),
) {
  return be.mutation(api.watch.save, {
    viewerId: viewer.id,
    mediaId,
    positionSec: Math.max(0, Number(positionSec) || 0),
    durationSec: Math.max(0, Number(durationSec) || 0),
    now: now.getTime(),
  });
}

export function resumePosition(be: Backend, viewer: Viewer, mediaId: string) {
  return be.query(api.watch.positionFor, { viewerId: viewer.id, mediaId });
}
