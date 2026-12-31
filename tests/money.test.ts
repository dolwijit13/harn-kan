import { describe, expect, it } from "vitest";
import {
  calculateItemizedSplits,
  calculateMemberNetBalances,
  calculatePairwiseBalances,
  calculateSplits,
  centsToDecimal,
  convertToBaseCents,
  decimalToCents,
  simplifyDebts,
} from "@/lib/money";

describe("money & multi-currency math", () => {
  it("parses and formats exact cents without floating-point drift", () => {
    expect(decimalToCents("0.10") + decimalToCents("0.20")).toBe(30);
    expect(centsToDecimal(decimalToCents("100.01"))).toBe("100.01");
    expect(decimalToCents("100.005")).toBe(10001);
  });

  it("TC_03: converts multi-currency snapshot using exact BigInt FX math", () => {
    // 10,000 JPY at 0.223456 THB/JPY => 2,234.56 THB
    const origCents = decimalToCents("10000.00");
    const baseCents = convertToBaseCents(origCents, "0.223456");
    expect(baseCents).toBe(223456);
    expect(centsToDecimal(baseCents)).toBe("2234.56");

    // Manual override rate (e.g., YouTrip rate) produces a different deterministic snapshot
    const overrideCents = convertToBaseCents(origCents, "0.230000");
    expect(overrideCents).toBe(230000);
  });

  it("TC_04: distributes remainder cents deterministically (100.01 / 2 and 100.00 / 3)", () => {
    const split2 = calculateSplits({
      baseAmountCents: decimalToCents("100.01"),
      splitType: "equal",
      participants: [{ userId: "partner" }, { userId: "me" }],
      paidByUserId: "me",
    });
    expect(split2.reduce((s, r) => s + r.owedCents, 0)).toBe(10001);
    expect(split2.find((s) => s.userId === "me")?.owedAmountBase).toBe("50.01");
    expect(split2.find((s) => s.userId === "partner")?.owedAmountBase).toBe("50.00");

    const split3 = calculateSplits({
      baseAmountCents: decimalToCents("100.00"),
      splitType: "equal",
      participants: [{ userId: "a" }, { userId: "b" }, { userId: "c" }],
      paidByUserId: "a",
    });
    expect(split3.reduce((s, r) => s + r.owedCents, 0)).toBe(10000);
    expect(split3.map((s) => s.owedCents)).toEqual([3334, 3333, 3333]);
  });

  it("TC_05: supports all 5 split modes and rejects invalid totals", () => {
    const exact = calculateSplits({
      baseAmountCents: 100000,
      splitType: "exact",
      participants: [
        { userId: "me", value: "350.00" },
        { userId: "partner", value: "650.00" },
      ],
      paidByUserId: "me",
    });
    expect(exact.find((s) => s.userId === "partner")?.owedAmountBase).toBe("650.00");

    expect(() =>
      calculateSplits({
        baseAmountCents: 100000,
        splitType: "exact",
        participants: [
          { userId: "me", value: "300.00" },
          { userId: "partner", value: "600.00" },
        ],
        paidByUserId: "me",
      })
    ).toThrow(/must equal total/);

    const pct = calculateSplits({
      baseAmountCents: 200000,
      splitType: "percentage",
      participants: [
        { userId: "me", value: "60" },
        { userId: "partner", value: "40" },
      ],
      paidByUserId: "me",
    });
    expect(pct.find((s) => s.userId === "me")?.owedAmountBase).toBe("1200.00");
    expect(pct.find((s) => s.userId === "partner")?.owedAmountBase).toBe("800.00");

    expect(() =>
      calculateSplits({
        baseAmountCents: 200000,
        splitType: "percentage",
        participants: [
          { userId: "me", value: "60" },
          { userId: "partner", value: "30" },
        ],
        paidByUserId: "me",
      })
    ).toThrow(/100%/);

    const shares = calculateSplits({
      baseAmountCents: 30000,
      splitType: "shares",
      participants: [
        { userId: "me", value: "2" },
        { userId: "partner", value: "1" },
      ],
      paidByUserId: "me",
    });
    expect(shares.find((s) => s.userId === "me")?.owedAmountBase).toBe("200.00");
    expect(shares.find((s) => s.userId === "partner")?.owedAmountBase).toBe("100.00");

    const fullOwed = calculateSplits({
      baseAmountCents: 50000,
      splitType: "full_owed",
      participants: [{ userId: "partner" }],
      paidByUserId: "me",
    });
    expect(fullOwed).toHaveLength(1);
    expect(fullOwed[0]).toMatchObject({ userId: "partner", owedAmountBase: "500.00" });
  });

  it("TC_06 & TC_07: updates net balance on settlements and excludes soft-deleted expenses", () => {
    const expenses = [
      {
        paidBy: "me",
        deletedAt: null,
        splits: [
          { userId: "me", owedAmountBase: "500.00" },
          { userId: "partner", owedAmountBase: "500.00" },
        ],
      },
      {
        paidBy: "partner",
        deletedAt: new Date("2026-12-01T00:00:00Z"), // soft-deleted, must be ignored
        splits: [
          { userId: "me", owedAmountBase: "900.00" },
          { userId: "partner", owedAmountBase: "100.00" },
        ],
      },
    ];

    const beforeSettle = calculateMemberNetBalances(expenses, [], ["me", "partner"]);
    expect(beforeSettle.me).toBe(50000);
    expect(beforeSettle.partner).toBe(-50000);

    // Partial settlement: partner pays back 200.00
    const partial = calculatePairwiseBalances(
      expenses,
      [{ fromUserId: "partner", toUserId: "me", amountBase: "200.00" }],
      "me"
    );
    expect(partial.partner).toBe(30000);

    // Full settlement: partner pays back 500.00
    const full = calculateMemberNetBalances(
      expenses,
      [{ fromUserId: "partner", toUserId: "me", amountBase: "500.00" }],
      ["me", "partner"]
    );
    expect(full.me).toBe(0);
    expect(full.partner).toBe(0);
  });

  it("computes the pairwise balance of the member who owes", () => {
    const expenses = [
      { paidBy: "partner", deletedAt: null, splits: [{ userId: "me", owedAmountBase: "500.00" }] },
    ];
    expect(calculatePairwiseBalances(expenses, [], "me").partner).toBe(-50000);

    const settlement = { fromUserId: "me", toUserId: "partner", amountBase: "200.00" };
    expect(calculatePairwiseBalances(expenses, [settlement], "me").partner).toBe(-30000);
  });

  it("RQ_12: calculates itemized bill with Service Charge 10%, VAT 7%, and FX snapshot", () => {
    const res = calculateItemizedSplits({
      items: [
        { name: "Steak", amount: "500.00", assignedUserIds: ["me"] },
        { name: "Salad", amount: "300.00", assignedUserIds: ["partner"] },
        { name: "Shared Wine", amount: "200.00", assignedUserIds: ["me", "partner"] },
      ],
      serviceChargePct: "10",
      vatPct: "7",
      exchangeRate: "1.000000",
      paidByUserId: "me",
    });

    // Subtotal 1000.00 -> SC 100.00 -> preVAT 1100.00 -> VAT 77.00 -> Total 1177.00
    expect(res.subtotalOriginalCents).toBe(100000);
    expect(res.serviceChargeOriginalCents).toBe(10000);
    expect(res.vatOriginalCents).toBe(7700);
    expect(res.totalOriginalCents).toBe(117700);
    expect(res.baseAmountCents).toBe(117700);

    // me subtotal = 600 (60%), partner subtotal = 400 (40%)
    expect(res.splits.reduce((s, r) => s + r.owedCents, 0)).toBe(117700);
    expect(res.splits.find((s) => s.userId === "me")?.owedAmountBase).toBe("706.20");
    expect(res.splits.find((s) => s.userId === "partner")?.owedAmountBase).toBe("470.80");
  });

  it("RQ_14: simplifies debts with minimum transfers and exact conservation", () => {
    const transfers = simplifyDebts({
      alice: 50000,
      bob: -30000,
      carol: -20000,
    });
    expect(transfers).toHaveLength(2);
    expect(transfers).toEqual([
      { fromUserId: "bob", toUserId: "alice", amountCents: 30000, amountBase: "300.00" },
      { fromUserId: "carol", toUserId: "alice", amountCents: 20000, amountBase: "200.00" },
    ]);

    expect(simplifyDebts({ alice: 40000, bob: 10000, carol: -30000, dave: -20000 })).toEqual([
      { fromUserId: "carol", toUserId: "alice", amountCents: 30000, amountBase: "300.00" },
      { fromUserId: "dave", toUserId: "alice", amountCents: 10000, amountBase: "100.00" },
      { fromUserId: "dave", toUserId: "bob", amountCents: 10000, amountBase: "100.00" },
    ]);

    const transfers4 = simplifyDebts({
      a: 40000,
      b: 10000,
      c: -35000,
      d: -15000,
    });
    const totalOut = transfers4.reduce((s, t) => s + t.amountCents, 0);
    expect(totalOut).toBe(50000);
    expect(transfers4.length).toBeLessThanOrEqual(3);
  });
});
