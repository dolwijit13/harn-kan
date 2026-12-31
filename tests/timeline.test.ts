import { describe, expect, it } from "vitest";
import { PICK_TEXT } from "@/lib/i18n";
import { buildTimeline, filterSettlements } from "@/lib/timeline";
import type { ExpenseDTO, SettlementDTO } from "@/lib/types";

const t = PICK_TEXT.th;

function makeExpense(overrides: Partial<ExpenseDTO> & { id: string }): ExpenseDTO {
  return {
    groupId: "g1",
    description: "ข้าวเย็น",
    originalAmount: "100.00",
    originalCurrency: "THB",
    exchangeRate: "1.000000",
    baseAmount: "100.00",
    baseCurrency: "THB",
    paidBy: "u1",
    paidByName: "Bump",
    splitType: "equal",
    categoryId: "c1",
    category: {
      id: "c1",
      slug: "food",
      name: "Food",
      nameTh: "อาหาร",
      icon: "Utensils",
      color: "#0f766e",
    },
    expenseDate: "2026-12-31",
    note: null,
    hasReceipt: false,
    itemizedData: null,
    createdAt: "2026-12-31T10:00:00.000Z",
    splits: [],
    ...overrides,
  };
}

function makeSettlement(overrides: Partial<SettlementDTO> & { id: string }): SettlementDTO {
  return {
    groupId: "g1",
    fromUserId: "u1",
    fromUserName: "Bump",
    toUserId: "u2",
    toUserName: "Yo!",
    amountBase: "339.28",
    currency: "THB",
    settledAt: "2026-12-31T12:00:00.000Z",
    note: null,
    createdBy: "u1",
    ...overrides,
  };
}

describe("timeline helpers", () => {
  it("interleaves expenses and settlements by date and sortTime descending and applies limit", () => {
    const e1 = makeExpense({
      id: "e1",
      expenseDate: "2026-12-31",
      createdAt: "2026-12-31T08:00:00.000Z",
    });
    const e2 = makeExpense({
      id: "e2",
      expenseDate: "2026-12-31",
      createdAt: "2026-12-31T15:00:00.000Z",
    });
    const s1 = makeSettlement({
      id: "s1",
      settledAt: "2026-12-31T11:00:00.000Z",
    });
    const s2 = makeSettlement({
      id: "s2",
      settledAt: "2027-01-02T03:00:00.000Z",
    });

    const full = buildTimeline({ expenses: [e1, e2], settlements: [s1, s2] });
    expect(
      full.map((item) => (item.kind === "expense" ? item.expense.id : item.settlement.id))
    ).toEqual(["s2", "e2", "s1", "e1"]);

    const limited = buildTimeline({ expenses: [e1, e2], settlements: [s1, s2], limit: 2 });
    expect(
      limited.map((item) => (item.kind === "expense" ? item.expense.id : item.settlement.id))
    ).toEqual(["s2", "e2"]);
  });

  it("filters settlements by month, category, currency, and search", () => {
    const sDecThb = makeSettlement({
      id: "s1",
      settledAt: "2026-12-31T05:00:00.000Z",
      currency: "THB",
      note: "PromptPay",
    });
    const sJanJpy = makeSettlement({
      id: "s2",
      settledAt: "2027-01-15T05:00:00.000Z",
      currency: "JPY",
      fromUserId: "u2",
      fromUserName: "Yo!",
      toUserId: "u1",
      toUserName: "Bump",
      note: null,
    });
    const all = [sDecThb, sJanJpy];

    expect(filterSettlements(all, { month: "2026-12" }, t).map((s) => s.id)).toEqual(["s1"]);
    expect(filterSettlements(all, { categoryId: "c1" }, t)).toEqual([]);
    expect(filterSettlements(all, { currency: "JPY" }, t).map((s) => s.id)).toEqual(["s2"]);
    expect(filterSettlements(all, { search: "promptpay" }, t).map((s) => s.id)).toEqual(["s1"]);
    expect(filterSettlements(all, { search: "การโอน" }, t).map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(filterSettlements(all, { search: "yo!", myId: "u1" }, t).map((s) => s.id)).toEqual([
      "s1",
      "s2",
    ]);
    expect(filterSettlements(all, { search: "คุณโอนให้", myId: "u1" }, t).map((s) => s.id)).toEqual([
      "s1",
    ]);
    expect(
      filterSettlements(all, { search: "you →", myId: "u1" }, PICK_TEXT.en).map((s) => s.id)
    ).toEqual(["s1"]);
  });
});
