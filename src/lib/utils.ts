import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Language, LocalizedText, PickText } from "./i18n";

/** The Thai locale counts Buddhist years, and the British one puts the day before the month. */
const DATE_LOCALES: LocalizedText = { th: "th-TH", en: "en-GB" };

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getCurrentMonthString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function getTodayDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [yStr, mStr] = month.split("-");
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function formatMonthLabel(month: string, language: Language): string {
  const [yStr, mStr] = month.split("-");
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));
  return new Intl.DateTimeFormat(DATE_LOCALES[language], {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatShortMonthLabel(month: string, language: Language): string {
  const [yStr, mStr] = month.split("-");
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));
  return new Intl.DateTimeFormat(DATE_LOCALES[language], {
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

export function formatDisplayDate(dateStr: string, language: Language): string {
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat(DATE_LOCALES[language], {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function formatWeekday(dateStr: string, language: Language): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[language], {
    weekday: language === "th" ? "long" : "short",
    timeZone: "UTC",
  })
    .format(new Date(`${dateStr}T00:00:00Z`))
    .replace(/^วัน/, "");
}

export function formatDateTime(isoStr: string, language: Language): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[language], {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(isoStr));
}

/** Adds a space where Thai text meets a name in Latin letters. */
export function spaceLatin(text: string): string {
  return text.replace(/[\u0E00-\u0E7F](?=[A-Za-z])|[A-Za-z](?=[\u0E00-\u0E7F])/g, "$& ");
}

/** Says who pays whom, with "คุณ" or "You" for the member `meId`. */
export function transferLabel(
  transfer: {
    fromUserId: string;
    fromUserName: string | null;
    toUserId: string;
    toUserName: string | null;
  },
  meId: string | undefined,
  t: PickText
): string {
  const nameOf = (id: string, name: string | null) =>
    id === meId ? t("คุณ", "You") : (name ?? t("สมาชิก", "Member"));
  const from = nameOf(transfer.fromUserId, transfer.fromUserName);
  const to = nameOf(transfer.toUserId, transfer.toUserName);
  const gap = transfer.fromUserId === meId ? "" : " ";
  return spaceLatin(t(`${from}${gap}โอนให้${to}`, `${from} → ${to}`));
}
