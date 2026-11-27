"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import type { Role } from "@/lib/access";
import {
  cancelInviteAction,
  hideAlbumAction,
  setRoleAction,
  setStatusAction,
  unhideAlbumAction,
  type AdminResult,
} from "@/server/admin-actions";

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (fn: () => Promise<AdminResult>) =>
    start(async () => {
      const res = await fn();
      setError(res.error ?? null);
    });
  return { pending, error, go };
}

const roleLabel: Record<Role, string> = {
  OWNER: "Owner",
  ADMIN: "Family admin",
  MEMBER: "Member",
  VIEWER: "Viewer",
};

/** EF-301: role and account switch for one person, shown only where the viewer may change them. */
export function PersonControls({
  userId,
  name,
  role,
  status,
  roles,
}: {
  userId: string;
  name: string;
  role: Role;
  status: "ACTIVE" | "DISABLED";
  roles: Role[];
}) {
  const { pending, error, go } = useAction();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor={`role-${userId}`}>
        Role for {name}
      </label>
      <select
        id={`role-${userId}`}
        defaultValue={role}
        disabled={pending}
        onChange={(e) => go(() => setRoleAction(userId, e.target.value as Role))}
        className="h-9 rounded border border-white/10 bg-surface-raised px-2 text-sm"
      >
        {roles.map((r) => (
          <option key={r} value={r}>
            {roleLabel[r]}
          </option>
        ))}
      </select>
      {status === "ACTIVE" ? (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => setConfirming(true)}>
          Disable
        </Button>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => go(() => setStatusAction(userId, "ACTIVE"))}
        >
          Enable
        </Button>
      )}
      {error ? <span className="text-xs text-danger">{error}</span> : null}
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Disable ${name}?`}
        actions={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirming(false);
                go(() => setStatusAction(userId, "DISABLED"));
              }}
            >
              Disable
            </Button>
          </>
        }
      >
        They are signed out everywhere and can&apos;t sign in until you enable them again. Their albums stay
        as they are.
      </Modal>
    </div>
  );
}

export function CancelInviteButton({ inviteId }: { inviteId: string }) {
  const { pending, error, go } = useAction();
  return (
    <span className="flex items-center gap-2">
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => go(() => cancelInviteAction(inviteId))}
      >
        Cancel invite
      </Button>
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </span>
  );
}

/** EF-303: an admin takes a Public album off the family's screens without deleting anything. */
export function HideAlbumButton({ albumId, title }: { albumId: string; title: string }) {
  const { pending, error, go } = useAction();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Hide from family
      </Button>
      {error ? <span className="text-xs text-danger">{error}</span> : null}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Hide this album?"
        actions={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={pending}
              onClick={() => {
                setOpen(false);
                go(() => hideAlbumAction(albumId));
              }}
            >
              Hide album
            </Button>
          </>
        }
      >
        &ldquo;{title}&rdquo; disappears for everyone except the person who made it. Nothing is deleted; you
        can unhide it from the Admin page.
      </Modal>
    </>
  );
}

export function UnhideButton({ albumId }: { albumId: string }) {
  const { pending, error, go } = useAction();
  return (
    <span className="flex items-center gap-2">
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        onClick={() => go(() => unhideAlbumAction(albumId))}
      >
        Unhide
      </Button>
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </span>
  );
}
