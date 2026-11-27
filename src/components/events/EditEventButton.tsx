"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { EventForm, type EventFormValues } from "./EventForm";

export function EditEventButton({ initial }: { initial: EventFormValues }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Edit event
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Edit event">
        {open ? <EventForm initial={initial} onSaved={() => setOpen(false)} /> : null}
      </Modal>
    </>
  );
}
