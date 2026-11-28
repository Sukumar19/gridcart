"use client";

import { useEffect, useRef, type ReactNode } from "react";

const POSITION = {
  left: "inset-y-0 left-0 h-dvh w-72 max-w-[85vw]",
  bottom: "inset-x-0 bottom-0 top-auto max-h-[88dvh] w-full max-w-none rounded-t-section",
} as const;

// A side or bottom panel on the native <dialog>: focus stays inside, Escape closes, the page behind is inert.
export function Drawer({
  open,
  onClose,
  label,
  side = "left",
  className = "",
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  side?: keyof typeof POSITION;
  className?: string;
  children: ReactNode;
}) {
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
      aria-label={label}
      // A nested dialog's close event bubbles up to here and must not close this one.
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`fixed m-0 overflow-y-auto p-0 backdrop:bg-ink/50 ${POSITION[side]} ${className}`}
    >
      {open && children}
    </dialog>
  );
}
