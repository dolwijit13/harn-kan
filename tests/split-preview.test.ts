import { describe, expect, it } from "vitest";
import { previewSplit } from "@/lib/split-preview";

type Draft = Parameters<typeof previewSplit>[0];

function preview(changes: Partial<Draft>) {
  return previewSplit({
    splitType: "equal",
    amount: "100",
    exchangeRate: "1.000000",
    baseCurrency: "THB",
    paidBy: "a",
    participants: [{ userId: "a" }, { userId: "b" }],
    items: [],
    serviceChargePct: "0",
    vatPct: "0",
    ...changes,
  });
}

const withValues = (a: string, b: string) => [
  { userId: "a", value: a },
  { userId: "b", value: b },
];

describe("previewSplit", () => {
  it("splits the converted amount", () => {
    const result = preview({ exchangeRate: "0.25" });
    expect(result.baseCents).toBe(2500);
    expect(result.splits?.map((s) => s.owedCents)).toEqual([1250, 1250]);
  });

  it("shows no split and no error before there is an amount or a rate", () => {
    expect(preview({ amount: "" })).toMatchObject({ splits: null, error: null });
    expect(preview({ exchangeRate: "" })).toMatchObject({
      originalCents: 10000,
      baseCents: 0,
      splits: null,
      error: null,
    });
  });

  it.each([
    ["exact", "60", "30", "฿10.00 left"],
    ["exact", "60", "50", "฿10.00 too much"],
    ["percentage", "60", "30", "The total is 90%. It must be 100%"],
  ] as const)("explains a mismatch in %s parts %s and %s", (splitType, a, b, text) => {
    const result = preview({ splitType, participants: withValues(a, b) });
    expect(result.error?.en).toBe(text);
    expect(result.splits).toBeNull();
    expect(result.baseCents).toBe(10000);
  });

  it.each(["exact", "percentage"] as const)("accepts %s parts that add up", (splitType) => {
    const result = preview({ splitType, participants: withValues("60", "40") });
    expect(result.splits?.map((s) => s.owedCents)).toEqual([6000, 4000]);
  });

  it("shows the error of a part that isn't a number", () => {
    const result = preview({ splitType: "exact", participants: withValues("1e2", "0") });
    expect(result.error?.en).toBe(`"1e2" isn't a valid number`);
  });

  it("converts an itemized bill with its service charge once there is a rate", () => {
    const items = [{ name: "Pork", amount: "50", assignedUserIds: ["b"] }];
    const draft = { splitType: "itemized", items, serviceChargePct: "10" } as const;
    expect(preview({ ...draft, exchangeRate: "0.2" })).toMatchObject({
      originalCents: 5500,
      baseCents: 1100,
      splits: [{ userId: "b", owedCents: 1100 }],
    });
    expect(preview({ ...draft, exchangeRate: "" })).toMatchObject({ baseCents: 0, splits: null });
  });

  it("adds up the items that have a price", () => {
    const items = [
      { name: "Pork", amount: "50", assignedUserIds: ["b"] },
      { name: "", amount: "", assignedUserIds: ["a"] },
    ];
    const result = preview({ splitType: "itemized", items });
    expect(result.originalCents).toBe(5000);
    expect(result.splits).toMatchObject([{ userId: "b", owedCents: 5000 }]);
    expect(preview({ splitType: "itemized" }).error?.en).toBe("Enter item prices to see the split");
  });
});
