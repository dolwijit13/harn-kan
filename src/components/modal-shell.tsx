"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, X } from "lucide-react";
import { useLanguage } from "./language-provider";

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
  const { t } = useLanguage();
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
        className={`relative z-10 w-full ${wide ? "sm:max-w-lg" : "sm:max-w-md"} max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-surface will-change-transform ${closing ? "hk-sheet-exit" : "hk-sheet-enter"}`}
      >
        <div className="flex justify-center pt-2 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-line" />
        </div>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-surface px-5 py-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="-ml-3 rounded-full p-3 text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
              aria-label={t("ย้อนกลับ", "Back")}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          <h2 className="min-w-0 break-words text-[17px] font-semibold text-ink">{title}</h2>
          {onBack ? (
            <span className="w-8 shrink-0" />
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="-mr-3 shrink-0 rounded-full p-3 text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
              aria-label={t("ปิด", "Close")}
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="px-5 pb-safe pt-2">{children}</div>
      </div>
    </div>
  );
}
