"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { createAlbumAction, type AlbumFormState } from "@/server/album-actions";

type EventOption = { id: string; title: string; functions: { id: string; name: string }[] };

function Submit() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Creating…" : "Create album"}
    </Button>
  );
}

const selectClass = "h-12 rounded border border-white/10 bg-surface-raised px-3 text-base";

/** EF-112: create an album under an event and function. It starts Private. */
export function NewAlbumForm({ events }: { events: EventOption[] }) {
  const [state, action] = useActionState(createAlbumAction, {} as AlbumFormState);
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const fns = events.find((e) => e.id === eventId)?.functions ?? [];

  if (events.length === 0) return <p className="text-text-muted">No events yet. Ask George to add one.</p>;

  return (
    <form action={action} className="grid gap-4 md:grid-cols-2">
      {state.error ? (
        <p
          role="alert"
          className="rounded border-l-4 border-l-danger bg-surface-raised px-3 py-2 text-sm md:col-span-2"
        >
          {state.error}
        </p>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="album-event" className="text-sm font-medium">
          Event
        </label>
        <select
          id="album-event"
          name="eventId"
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
          className={selectClass}
        >
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="album-function" className="text-sm font-medium">
          Function
        </label>
        <select
          id="album-function"
          name="functionId"
          key={eventId}
          defaultValue={fns[0]?.id ?? ""}
          className={selectClass}
        >
          {fns.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
          <option value="">Not sure / other</option>
        </select>
      </div>
      <Input
        label="Album title"
        name="title"
        required
        maxLength={120}
        placeholder="Reception — from my phone"
      />
      <Input
        label="Description (optional)"
        name="description"
        maxLength={1000}
        placeholder="A line about what's inside"
      />
      <div className="flex items-center gap-3 md:col-span-2">
        <Submit />
        <p className="text-sm text-text-muted">
          New albums start Private. You decide when the family sees them.
        </p>
      </div>
    </form>
  );
}
