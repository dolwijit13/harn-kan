import { ChevronLeft, ChevronRight } from "lucide-react";
import { shiftMonth } from "@/lib/utils";
import { useLanguage } from "./language-provider";

export function MonthPicker({
  month,
  onChange,
  children,
}: {
  month: string;
  onChange: (month: string) => void;
  children: React.ReactNode;
}) {
  const { t } = useLanguage();
  const buttonClass =
    "flex h-11 w-11 items-center justify-center rounded-xl text-ink hover:bg-surface-muted";
  return (
    <div className="flex items-center justify-between">
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, -1))}
        className={buttonClass}
        aria-label={t("เดือนก่อน", "Previous month")}
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      {children}
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, 1))}
        className={buttonClass}
        aria-label={t("เดือนถัดไป", "Next month")}
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}
