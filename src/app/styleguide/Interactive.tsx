"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ToastProvider, useToast } from "@/components/ui/Toast";

function Demo() {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Open modal
      </Button>
      <Button variant="secondary" onClick={() => toast("Album switched to Public.", "info")}>
        Info toast
      </Button>
      <Button variant="secondary" onClick={() => toast("12 photos uploaded.", "success")}>
        Success toast
      </Button>
      <Button variant="secondary" onClick={() => toast("IMG_2041.HEIC failed. Retry?", "error")}>
        Error toast
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Make this album Public?"
        actions={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setOpen(false);
                toast("Album is now Public.", "success");
              }}
            >
              Make Public
            </Button>
          </>
        }
      >
        Everyone signed in to Eventflix will see &ldquo;Getting ready&rdquo; in the Ceremony row.
      </Modal>
    </div>
  );
}

export function Interactive() {
  return (
    <ToastProvider>
      <Demo />
    </ToastProvider>
  );
}
