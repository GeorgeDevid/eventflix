/**
 * The one access check every album and media query goes through (EF-132).
 * Rules: plan doc section 2 "Visibility rules".
 */

export type Role = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

export type Viewer = {
  id: string;
  role: Role;
  status: "ACTIVE" | "DISABLED";
};

export type AlbumAccessFields = {
  ownerId: string;
  visibility: "PUBLIC" | "PRIVATE";
  deletedAt: Date | number | null;
  /** Set when an admin hid a Public album from the family (EF-303). */
  hiddenAt?: Date | number | null;
};

function active(viewer: Viewer | null | undefined): viewer is Viewer {
  return !!viewer && viewer.status === "ACTIVE";
}

/**
 * Public albums: every signed-in, active member. Private albums: only the owner.
 * Admins and the Owner role do NOT get to open other people's private albums.
 * Trashed albums, and albums an admin hid: only the owner (so they can restore or fix them).
 */
export function canView(viewer: Viewer | null | undefined, album: AlbumAccessFields): boolean {
  if (!active(viewer)) return false;
  if (viewer.id === album.ownerId) return true;
  if (album.deletedAt || album.hiddenAt) return false;
  return album.visibility === "PUBLIC";
}

/** Rename, move, delete, change visibility: the owner only. */
export function canEditAlbum(viewer: Viewer | null | undefined, album: AlbumAccessFields): boolean {
  return active(viewer) && viewer.id === album.ownerId;
}

/** Viewers watch; everyone else can create albums and upload. */
export function canUpload(viewer: Viewer | null | undefined): boolean {
  return active(viewer) && viewer.role !== "VIEWER";
}

/** Hide a Public album from Home (EF-303). Never grants access to Private content. */
export function canModerate(viewer: Viewer | null | undefined, album: AlbumAccessFields): boolean {
  return (
    active(viewer) && (viewer.role === "OWNER" || viewer.role === "ADMIN") && album.visibility === "PUBLIC"
  );
}

export function canManagePeople(viewer: Viewer | null | undefined): boolean {
  return active(viewer) && viewer.role === "OWNER";
}

/** Thrown when access is denied. Routes turn it into a 404 so private albums cannot be probed. */
export class NotFoundError extends Error {
  readonly status = 404;
  constructor() {
    super("Not found");
  }
}

export function assertCanView(viewer: Viewer | null | undefined, album: AlbumAccessFields | null): void {
  if (!album || !canView(viewer, album)) throw new NotFoundError();
}
