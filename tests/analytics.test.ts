import { describe, expect, it } from "vitest";
import { computeMonthlyAnalytics, type AnalyticsExpenseInput } from "@/lib/analytics";

const foodCat = {
  categoryId: "cat-food",
  categoryName: "Food & Dining",
  categoryNameTh: "อาหาร",
  categoryColor: "#0F766E",
  categoryIcon: "UtensilsCrossed",
};

const travelCat = {
  categoryId: "cat-travel",
  categoryName: "Travel",
  categoryNameTh: "ท่องเที่ยว",
  categoryColor: "#3D5A80",
  categoryIcon: "Plane",
};

describe("monthly analytics", () => {
  it("computes totals, shares, category donut, MoM change, and excludes soft-deleted items", () => {
    const expenses: AnalyticsExpenseInput[] = [
      {
        ...foodCat,
        expenseDate: "2026-11-10",
        baseAmount: "1000.00",
        paidBy: "me",
        deletedAt: null,
        splits: [
          { userId: "me", owedAmountBase: "500.00" },
          { userId: "partner", owedAmountBase: "500.00" },
        ],
      },
      {
        ...foodCat,
        expenseDate: "2026-12-05",
        baseAmount: "1200.00",
        paidBy: "me",
        deletedAt: null,
        splits: [
          { userId: "me", owedAmountBase: "600.00" },
          { userId: "partner", owedAmountBase: "600.00" },
        ],
      },
      {
        ...travelCat,
        expenseDate: "2026-12-18",
        baseAmount: "800.00",
        paidBy: "partner",
        deletedAt: null,
        splits: [
          { userId: "me", owedAmountBase: "200.00" },
          { userId: "partner", owedAmountBase: "600.00" },
        ],
      },
      {
        ...foodCat,
        expenseDate: "2026-12-20",
        baseAmount: "5000.00",
        paidBy: "me",
        deletedAt: "2026-12-21T00:00:00Z", // soft deleted
        splits: [
          { userId: "me", owedAmountBase: "2500.00" },
          { userId: "partner", owedAmountBase: "2500.00" },
        ],
      },
    ];

    const result = computeMonthlyAnalytics({
      expenses,
      currentUserId: "me",
      month: "2026-12",
      trendMonths: 6,
    });

    expect(result.totalHouseholdAmount).toBe("2000.00");
    expect(result.myShareAmount).toBe("800.00");
    expect(result.partnerShareAmount).toBe("1200.00");
    expect(result.myPaidAmount).toBe("1200.00");
    expect(result.previousMonthTotalAmount).toBe("1000.00");
    expect(result.momChangePercent).toBe(100);
    expect(result.expenseCount).toBe(2);

    expect(result.categoryBreakdown).toHaveLength(2);
    expect(result.categoryBreakdown[0]).toMatchObject({
      categoryId: "cat-food",
      totalAmount: "1200.00",
      percentage: 60,
      myShareAmount: "600.00",
      mySharePercentage: 75,
    });
    expect(result.categoryBreakdown[1]).toMatchObject({
      categoryId: "cat-travel",
      totalAmount: "800.00",
      percentage: 40,
      myShareAmount: "200.00",
      mySharePercentage: 25,
    });

    expect(result.monthlyTrend).toHaveLength(6);
    expect(result.monthlyTrend[4]).toMatchObject({
      month: "2026-11",
      totalAmount: "1000.00",
    });
    expect(result.monthlyTrend[5]).toMatchObject({
      month: "2026-12",
      totalAmount: "2000.00",
      myShareAmount: "800.00",
    });
  });

  it("returns null MoM change when previous month spending is zero", () => {
    const result = computeMonthlyAnalytics({
      expenses: [
        {
          ...foodCat,
          expenseDate: "2026-12-01",
          baseAmount: "300.00",
          paidBy: "me",
          deletedAt: null,
          splits: [{ userId: "me", owedAmountBase: "300.00" }],
        },
      ],
      currentUserId: "me",
      month: "2026-12",
    });

    expect(result.momChangePercent).toBeNull();
    expect(result.totalHouseholdAmount).toBe("300.00");
  });
});
