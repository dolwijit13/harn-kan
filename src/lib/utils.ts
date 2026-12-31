import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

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

export function formatMonthLabel(month: string): string {
  const [yStr, mStr] = month.split("-");
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));
  return new Intl.DateTimeFormat("th-TH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatShortMonthLabel(month: string): string {
  const [yStr, mStr] = month.split("-");
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));
  return new Intl.DateTimeFormat("th-TH", {
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

export function formatDisplayDate(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function formatWeekday(dateStr: string): string {
  return new Intl.DateTimeFormat("th-TH", { weekday: "long", timeZone: "UTC" })
    .format(new Date(`${dateStr}T00:00:00Z`))
    .replace(/^วัน/, "");
}

export function formatDateTime(isoStr: string): string {
  return new Intl.DateTimeFormat("th-TH", {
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

/** Says who pays whom, with "คุณ" for the member `meId`. */
export function transferLabel(
  transfer: {
    fromUserId: string;
    fromUserName: string | null;
    toUserId: string;
    toUserName: string | null;
  },
  meId: string | undefined
): string {
  const from =
    transfer.fromUserId === meId ? "คุณ" : `${transfer.fromUserName ?? "สมาชิก"} `;
  const to = transfer.toUserId === meId ? "คุณ" : (transfer.toUserName ?? "สมาชิก");
  return spaceLatin(`${from}โอนให้${to}`);
}
