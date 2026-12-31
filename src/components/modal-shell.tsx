"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, X } from "lucide-react";

export function ModalShell({
  open,
  onClose,
  onBack,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  /** Shows a back arrow in place of the close button. */
  onBack?: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      return;
    }
    if (rendered) {
      setClosing(true);
      const timer = setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 160);
      return () => clearTimeout(timer);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!rendered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [rendered, onClose]);

  if (!rendered) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`fixed inset-0 bg-black/40 ${closing ? "hk-backdrop-exit" : "hk-backdrop-enter"}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 w-full ${wide ? "sm:max-w-lg" : "sm:max-w-md"} max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-line bg-surface shadow-lg will-change-transform ${closing ? "hk-sheet-exit" : "hk-sheet-enter"}`}
      >
        <div className="flex justify-center pt-2 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-line" />
        </div>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="-ml-1.5 rounded-full p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
              aria-label="Back"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {onBack ? (
            <span className="w-8" />
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="p-5 pb-safe">{children}</div>
      </div>
    </div>
  );
}
