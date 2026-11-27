import { describe, expect, it } from "vitest";
import {
  assertCanView,
  canEditAlbum,
  canModerate,
  canUpload,
  canView,
  NotFoundError,
  type Viewer,
} from "../access";

const owner: Viewer = { id: "u-owner", role: "MEMBER", status: "ACTIVE" };
const cousin: Viewer = { id: "u-cousin", role: "MEMBER", status: "ACTIVE" };
const admin: Viewer = { id: "u-admin", role: "ADMIN", status: "ACTIVE" };
const siteOwner: Viewer = { id: "u-george", role: "OWNER", status: "ACTIVE" };
const elder: Viewer = { id: "u-elder", role: "VIEWER", status: "ACTIVE" };
const disabled: Viewer = { id: "u-gone", role: "MEMBER", status: "DISABLED" };

const pub = { ownerId: owner.id, visibility: "PUBLIC" as const, deletedAt: null };
const priv = { ownerId: owner.id, visibility: "PRIVATE" as const, deletedAt: null };
const trashed = { ...pub, deletedAt: new Date("2027-01-20") };

describe("canView", () => {
  it("lets every active member see public albums", () => {
    for (const v of [owner, cousin, admin, siteOwner, elder]) expect(canView(v, pub)).toBe(true);
  });
  it("keeps private albums to the owner — even admins and the site owner are refused", () => {
    expect(canView(owner, priv)).toBe(true);
    for (const v of [cousin, admin, siteOwner, elder]) expect(canView(v, priv)).toBe(false);
  });
  it("refuses signed-out and disabled users", () => {
    expect(canView(null, pub)).toBe(false);
    expect(canView(undefined, pub)).toBe(false);
    expect(canView(disabled, pub)).toBe(false);
    expect(canView({ ...owner, status: "DISABLED" }, priv)).toBe(false);
  });
  it("shows trashed albums only to their owner", () => {
    expect(canView(owner, trashed)).toBe(true);
    expect(canView(cousin, trashed)).toBe(false);
  });
});

describe("other permissions", () => {
  it("only the owner edits an album", () => {
    expect(canEditAlbum(owner, pub)).toBe(true);
    expect(canEditAlbum(siteOwner, pub)).toBe(false);
  });
  it("viewers cannot upload", () => {
    expect(canUpload(elder)).toBe(false);
    expect(canUpload(cousin)).toBe(true);
    expect(canUpload(disabled)).toBe(false);
  });
  it("admins can moderate public albums but never private ones", () => {
    expect(canModerate(admin, pub)).toBe(true);
    expect(canModerate(admin, priv)).toBe(false);
    expect(canModerate(cousin, pub)).toBe(false);
  });
});

describe("assertCanView", () => {
  it("throws a 404 for missing or forbidden albums so private ones can't be probed", () => {
    expect(() => assertCanView(cousin, priv)).toThrow(NotFoundError);
    expect(() => assertCanView(cousin, null)).toThrow(NotFoundError);
    expect(() => assertCanView(cousin, pub)).not.toThrow();
  });
});

describe("hidden albums (EF-303)", () => {
  it("a hidden Public album is visible to its owner only", () => {
    const hidden = { ...pub, hiddenAt: new Date() };
    expect(canView(owner, hidden)).toBe(true);
    for (const v of [cousin, admin, siteOwner, elder]) expect(canView(v, hidden)).toBe(false);
  });
});
