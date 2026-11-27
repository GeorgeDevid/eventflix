"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { createEventAction, updateEventAction, type EventFormState } from "@/server/event-actions";

export type EventFormValues = {
  id?: string;
  title: string;
  startDate: string; // yyyy-mm-dd or ""
  endDate: string;
  isFeatured: boolean;
  functions: string[];
};

const blank: EventFormValues = { title: "", startDate: "", endDate: "", isFeatured: false, functions: [] };

/** EF-111: create or edit an event and its functions (one per line, in order). */
export function EventForm({ initial = blank, onSaved }: { initial?: EventFormValues; onSaved?: () => void }) {
  const editing = !!initial.id;
  const [state, action, pending] = useActionState(async (prev: EventFormState, fd: FormData) => {
    const next = await (editing ? updateEventAction : createEventAction)(prev, fd);
    if (next.saved) onSaved?.();
    return next;
  }, {} as EventFormState);

  return (
    <form action={action} className="grid gap-4 text-text md:grid-cols-2">
      {initial.id ? <input type="hidden" name="eventId" value={initial.id} /> : null}
      {state.error ? (
        <p
          role="alert"
          className="rounded border-l-4 border-l-danger bg-surface-raised px-3 py-2 text-sm md:col-span-2"
        >
          {state.error}
        </p>
      ) : null}
      <div className="md:col-span-2">
        <Input
          label="Event name"
          name="title"
          required
          maxLength={120}
          defaultValue={initial.title}
          placeholder="Anu & Rahul Wedding"
        />
      </div>
      <Input label="Starts (optional)" name="startDate" type="date" defaultValue={initial.startDate} />
      <Input label="Ends (optional)" name="endDate" type="date" defaultValue={initial.endDate} />
      <div className="flex flex-col gap-1.5 md:col-span-2">
        <label htmlFor="event-functions" className="text-sm font-medium">
          Functions <span className="font-normal text-text-muted">— one per line, in order</span>
        </label>
        <textarea
          id="event-functions"
          name="functions"
          rows={5}
          defaultValue={initial.functions.join("\n")}
          placeholder={"Mehndi\nSangeeth Night\nCeremony\nReception"}
          className="rounded border border-white/10 bg-surface-raised px-3 py-2 text-base"
        />
        {editing ? (
          <p className="text-sm text-text-muted">
            Albums stay with their function. A function that still has albums can&apos;t be removed.
          </p>
        ) : null}
      </div>
      <label className="flex items-center gap-2 text-sm md:col-span-2">
        <input
          type="checkbox"
          name="isFeatured"
          defaultChecked={initial.isFeatured}
          className="size-4 accent-[#c9184a]"
        />
        Feature on the home page banner (replaces the current one)
      </label>
      <div className="md:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : editing ? "Save event" : "Create event"}
        </Button>
      </div>
    </form>
  );
}
