"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import {
  editAlbumAction,
  setVisibilityAction,
  trashAlbumAction,
  type AlbumFormState,
} from "@/server/album-actions";

/** One switch for Public or Private (EF-131). Going Public asks for confirmation. */
export function VisibilitySwitch({
  albumId,
  visibility,
  title,
}: {
  albumId: string;
  visibility: "PUBLIC" | "PRIVATE";
  title: string;
}) {
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const isPublic = visibility === "PUBLIC";

  const change = (to: "PUBLIC" | "PRIVATE") => start(() => setVisibilityAction(albumId, to));

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={isPublic}
        aria-label="Public album"
        disabled={pending}
        onClick={() => (isPublic ? change("PRIVATE") : setConfirming(true))}
        className="relative h-7 w-12 shrink-0 rounded-full bg-surface-raised ring-1 ring-white/15 transition-colors disabled:opacity-60 aria-checked:bg-accent"
      >
        <span
          aria-hidden
          className={`absolute top-1 left-1 size-5 rounded-full bg-text transition-transform ${isPublic ? "translate-x-5" : ""}`}
        />
      </button>
      <div className="text-sm">
        <p className="font-semibold">{isPublic ? "Public" : "Private"}</p>
        <p className="text-text-muted">
          {isPublic ? "Everyone in the family can see it" : "Only you can see it"}
        </p>
      </div>
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Make this album Public?"
        actions={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setConfirming(false);
                change("PUBLIC");
              }}
            >
              Make Public
            </Button>
          </>
        }
      >
        Everyone signed in to Eventflix will see &ldquo;{title}&rdquo; on the home page.
      </Modal>
    </div>
  );
}

export function TrashButton({ albumId, title }: { albumId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Move to Trash
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Move to Trash?"
        actions={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={pending}
              onClick={() => start(() => trashAlbumAction(albumId))}
            >
              Move to Trash
            </Button>
          </>
        }
      >
        &ldquo;{title}&rdquo; disappears for everyone. You can restore it from My Eventflix for 30 days.
      </Modal>
    </>
  );
}

/** EF-143: change the album's title and description. */
export function EditAlbumButton({
  albumId,
  title,
  description,
}: {
  albumId: string;
  title: string;
  description: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (prev: AlbumFormState, fd: FormData) => {
    const next = await editAlbumAction(prev, fd);
    if (next.saved) setOpen(false);
    return next;
  }, {} as AlbumFormState);
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Edit details
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Edit album"
        actions={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="edit-album" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <form id="edit-album" action={action} className="flex flex-col gap-4 text-text">
          <input type="hidden" name="albumId" value={albumId} />
          {state.error ? (
            <p
              role="alert"
              className="rounded border-l-4 border-l-danger bg-surface-raised px-3 py-2 text-sm"
            >
              {state.error}
            </p>
          ) : null}
          <Input label="Album title" name="title" defaultValue={title} required maxLength={120} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="edit-album-description" className="text-sm font-medium">
              Description <span className="font-normal text-text-muted">(optional)</span>
            </label>
            <textarea
              id="edit-album-description"
              name="description"
              defaultValue={description ?? ""}
              maxLength={1000}
              rows={3}
              className="rounded border border-white/10 bg-surface-raised px-3 py-2 text-base"
            />
          </div>
        </form>
      </Modal>
    </>
  );
}
