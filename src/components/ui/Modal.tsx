"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "./Button";

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
};

/** Accessible modal built on the native <dialog> element (Esc closes, focus is trapped). */
export function Modal({ open, onClose, title, children, actions }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="bg-surface text-text m-auto w-[min(92vw,480px)] rounded-lg p-0 shadow-2xl backdrop:bg-black/70"
      aria-labelledby="modal-title"
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id="modal-title" className="text-xl font-semibold">
          {title}
        </h2>
        <div className="text-text-muted">{children}</div>
        <div className="flex justify-end gap-2">
          {actions ?? (
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}
