import { getTodayDateString, transferLabel } from "./utils";
import type { PickText } from "./i18n";
import type { ExpenseDTO, SettlementDTO } from "./types";

export type TimelineItem =
  | { kind: "expense"; date: string; sortTime: string; expense: ExpenseDTO }
  | { kind: "settlement"; date: string; sortTime: string; settlement: SettlementDTO };

export function settlementLocalDate(settledAt: string): string {
  return getTodayDateString(new Date(settledAt));
}

export function buildTimeline(params: {
  expenses: ExpenseDTO[];
  settlements?: SettlementDTO[];
  limit?: number;
}): TimelineItem[] {
  const { expenses, settlements = [], limit } = params;

  const items: TimelineItem[] = [
    ...expenses.map((expense): TimelineItem => ({
      kind: "expense",
      date: expense.expenseDate,
      sortTime: expense.createdAt,
      expense,
    })),
    ...settlements.map((settlement): TimelineItem => ({
      kind: "settlement",
      date: settlementLocalDate(settlement.settledAt),
      sortTime: settlement.settledAt,
      settlement,
    })),
  ];

  items.sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return b.sortTime.localeCompare(a.sortTime);
  });

  return limit !== undefined ? items.slice(0, limit) : items;
}

export function filterSettlements(
  settlements: SettlementDTO[],
  filters: {
    month?: string;
    categoryId?: string;
    currency?: string;
    search?: string;
    myId?: string;
  },
  t: PickText
): SettlementDTO[] {
  if (filters.categoryId) return [];

  const query = filters.search?.trim().toLowerCase() ?? "";

  return settlements.filter((s) => {
    if (filters.month && !settlementLocalDate(s.settledAt).startsWith(`${filters.month}-`)) {
      return false;
    }
    if (filters.currency && s.currency !== filters.currency) {
      return false;
    }
    if (query) {
      const haystack = [
        transferLabel(s, filters.myId, t),
        s.fromUserName ?? "",
        s.toUserName ?? "",
        s.note ?? "",
        t("การโอน", "Transfer"),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}
