import "server-only";
import { api } from "../../convex/_generated/api";
import type { Role, Viewer } from "@/lib/access";
import type { Backend } from "./backend";

export const setRole = (be: Backend, me: Viewer, userId: string, role: Role) =>
  be.mutation(api.admin.setRole, { viewerId: me.id, userId, role });

export const setStatus = (be: Backend, me: Viewer, userId: string, status: "ACTIVE" | "DISABLED") =>
  be.mutation(api.admin.setStatus, { viewerId: me.id, userId, status });

export const cancelInvite = (be: Backend, me: Viewer, inviteId: string) =>
  be.mutation(api.admin.cancelInvite, { viewerId: me.id, inviteId });

export const hideAlbum = (be: Backend, me: Viewer, albumId: string, now = new Date()) =>
  be.mutation(api.admin.hideAlbum, { viewerId: me.id, albumId, now: now.getTime() });

export const unhideAlbum = (be: Backend, me: Viewer, albumId: string) =>
  be.mutation(api.admin.unhideAlbum, { viewerId: me.id, albumId });

export const adminOverview = (be: Backend, me: Viewer) => be.query(api.admin.overview, { viewerId: me.id });
