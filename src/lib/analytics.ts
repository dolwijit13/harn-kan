import { decimalToCents, centsToDecimal } from "./money";
import { shiftMonth, formatShortMonthLabel } from "./utils";

export interface AnalyticsExpenseInput {
  expenseDate: string; // YYYY-MM-DD
  baseAmount: string;
  paidBy: string;
  categoryId: string;
  categoryName: string;
  categoryNameTh: string;
  categoryColor: string;
  categoryIcon: string;
  deletedAt: Date | string | null;
  splits: Array<{
    userId: string;
    owedAmountBase: string;
  }>;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  nameTh: string;
  color: string;
  icon: string;
  totalCents: number;
  totalAmount: string;
  myShareCents: number;
  myShareAmount: string;
  percentage: number;
  mySharePercentage: number;
  count: number;
}

export interface MonthlyTrendItem {
  month: string;
  label: string;
  totalCents: number;
  totalAmount: string;
  myShareCents: number;
  myShareAmount: string;
}

export interface MonthlyAnalyticsResult {
  month: string;
  previousMonth: string;
  totalHouseholdCents: number;
  totalHouseholdAmount: string;
  myShareCents: number;
  myShareAmount: string;
  partnerShareCents: number;
  partnerShareAmount: string;
  myPaidCents: number;
  myPaidAmount: string;
  previousMonthTotalCents: number;
  previousMonthTotalAmount: string;
  momChangePercent: number | null;
  expenseCount: number;
  categoryBreakdown: CategoryBreakdownItem[];
  monthlyTrend: MonthlyTrendItem[];
}

/**
 * Pure monthly analytics calculation.
 * Strictly excludes soft-deleted expenses and NEVER includes settlements.
 */
export function computeMonthlyAnalytics(params: {
  expenses: AnalyticsExpenseInput[];
  currentUserId: string;
  month: string; // YYYY-MM
  trendMonths?: 6 | 12;
}): MonthlyAnalyticsResult {
  const { expenses, currentUserId, month, trendMonths = 6 } = params;
  const previousMonth = shiftMonth(month, -1);

  const activeExpenses = expenses.filter((e) => e.deletedAt === null);

  let totalHouseholdCents = 0;
  let myShareCents = 0;
  let partnerShareCents = 0;
  let myPaidCents = 0;
  let previousMonthTotalCents = 0;
  let expenseCount = 0;

  const categoryMap = new Map<
    string,
    {
      categoryId: string;
      name: string;
      nameTh: string;
      color: string;
      icon: string;
      totalCents: number;
      myShareCents: number;
      count: number;
    }
  >();

  const trendKeys: string[] = [];
  for (let i = trendMonths - 1; i >= 0; i--) {
    trendKeys.push(shiftMonth(month, -i));
  }
  const trendMap = new Map<string, { totalCents: number; myShareCents: number }>(
    trendKeys.map((k) => [k, { totalCents: 0, myShareCents: 0 }])
  );

  for (const exp of activeExpenses) {
    const expMonth = exp.expenseDate.slice(0, 7);
    const expTotalCents = decimalToCents(exp.baseAmount);
    const mySplit = exp.splits.find((s) => s.userId === currentUserId);
    const expMyShareCents = mySplit ? decimalToCents(mySplit.owedAmountBase) : 0;

    const trendBucket = trendMap.get(expMonth);
    if (trendBucket) {
      trendBucket.totalCents += expTotalCents;
      trendBucket.myShareCents += expMyShareCents;
    }

    if (expMonth === previousMonth) {
      previousMonthTotalCents += expTotalCents;
    }

    if (expMonth !== month) continue;

    expenseCount += 1;
    totalHouseholdCents += expTotalCents;
    myShareCents += expMyShareCents;
    partnerShareCents += Math.max(0, expTotalCents - expMyShareCents);
    if (exp.paidBy === currentUserId) {
      myPaidCents += expTotalCents;
    }

    const existing = categoryMap.get(exp.categoryId);
    if (existing) {
      existing.totalCents += expTotalCents;
      existing.myShareCents += expMyShareCents;
      existing.count += 1;
    } else {
      categoryMap.set(exp.categoryId, {
        categoryId: exp.categoryId,
        name: exp.categoryName,
        nameTh: exp.categoryNameTh,
        color: exp.categoryColor,
        icon: exp.categoryIcon,
        totalCents: expTotalCents,
        myShareCents: expMyShareCents,
        count: 1,
      });
    }
  }

  const momChangePercent =
    previousMonthTotalCents === 0
      ? null
      : Math.round(
          ((totalHouseholdCents - previousMonthTotalCents) / previousMonthTotalCents) * 1000
        ) / 10;

  const categoryBreakdown: CategoryBreakdownItem[] = [...categoryMap.values()]
    .sort((a, b) => b.totalCents - a.totalCents)
    .map((c) => ({
      ...c,
      totalAmount: centsToDecimal(c.totalCents),
      myShareAmount: centsToDecimal(c.myShareCents),
      percentage:
        totalHouseholdCents === 0
          ? 0
          : Math.round((c.totalCents / totalHouseholdCents) * 1000) / 10,
      mySharePercentage:
        myShareCents === 0 ? 0 : Math.round((c.myShareCents / myShareCents) * 1000) / 10,
    }));

  const monthlyTrend: MonthlyTrendItem[] = trendKeys.map((k) => {
    const bucket = trendMap.get(k) ?? { totalCents: 0, myShareCents: 0 };
    return {
      month: k,
      label: formatShortMonthLabel(k),
      totalCents: bucket.totalCents,
      totalAmount: centsToDecimal(bucket.totalCents),
      myShareCents: bucket.myShareCents,
      myShareAmount: centsToDecimal(bucket.myShareCents),
    };
  });

  return {
    month,
    previousMonth,
    totalHouseholdCents,
    totalHouseholdAmount: centsToDecimal(totalHouseholdCents),
    myShareCents,
    myShareAmount: centsToDecimal(myShareCents),
    partnerShareCents,
    partnerShareAmount: centsToDecimal(partnerShareCents),
    myPaidCents,
    myPaidAmount: centsToDecimal(myPaidCents),
    previousMonthTotalCents,
    previousMonthTotalAmount: centsToDecimal(previousMonthTotalCents),
    momChangePercent,
    expenseCount,
    categoryBreakdown,
    monthlyTrend,
  };
}
