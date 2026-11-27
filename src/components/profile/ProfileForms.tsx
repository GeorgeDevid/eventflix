"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  changePasswordAction,
  removeAvatarAction,
  updateNameAction,
  uploadAvatarAction,
  type ProfileFormState,
} from "@/server/profile-actions";

function Result({ state }: { state: ProfileFormState }) {
  if (state.error)
    return (
      <p role="alert" className="rounded border-l-4 border-l-danger bg-surface-raised px-3 py-2 text-sm">
        {state.error}
      </p>
    );
  if (state.message)
    return (
      <p role="status" className="rounded border-l-4 border-l-success bg-surface-raised px-3 py-2 text-sm">
        {state.message}
      </p>
    );
  return null;
}

export function NameForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState(updateNameAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <Result state={state} />
      <Input
        label="Your name"
        name="name"
        defaultValue={name}
        required
        maxLength={80}
        hint="Shown on your albums."
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save name"}
        </Button>
      </div>
    </form>
  );
}

/** Shrinks the photo in the browser first (phones take 10 MB photos), then uploads it. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
    if (blob) return blob;
  } catch {
    // This browser can't decode it (e.g. HEIC in Chrome): send the original; the server converts it.
  }
  return file;
}

export function AvatarForm({ photoUrl, initial }: { photoUrl: string | null; initial: string }) {
  const [state, setState] = useState<ProfileFormState>({});
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const upload = (file: File) =>
    start(async () => {
      const fd = new FormData();
      const blob = await shrink(file);
      fd.set(
        "photo",
        new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: blob.type || file.type }),
      );
      setState(await uploadAvatarAction({}, fd));
    });

  return (
    <div className="flex flex-col gap-3">
      <Result state={state} />
      <div className="flex items-center gap-4">
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already resized
          <img src={photoUrl} alt="Your profile photo" className="size-20 rounded-full object-cover" />
        ) : (
          <span className="grid size-20 place-items-center rounded-full bg-gradient-to-br from-accent to-primary font-display text-4xl text-bg">
            {initial}
          </span>
        )}
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/*,.heic,.heif"
            className="sr-only"
            aria-label="Choose a profile photo"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f);
              e.target.value = "";
            }}
          />
          <Button type="button" disabled={pending} onClick={() => input.current?.click()}>
            {pending ? "Uploading…" : photoUrl ? "Change photo" : "Add a photo"}
          </Button>
          {photoUrl ? (
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => start(async () => setState(await removeAvatarAction()))}
            >
              Remove
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <Result state={state} />
      <Input
        label="Current password"
        name="current"
        type="password"
        autoComplete="current-password"
        required
      />
      <Input
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={10}
        hint="At least 10 characters."
      />
      <Input label="New password again" name="confirm" type="password" autoComplete="new-password" required />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Changing…" : "Change password"}
        </Button>
      </div>
    </form>
  );
}
