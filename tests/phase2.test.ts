import { describe, expect, it } from "vitest";
import { advanceRecurringDate } from "@/lib/recurring";
import { buildExpensesCsv, escapeCsvCell } from "@/lib/csv";
import { validateReceiptUpload } from "@/lib/upload-security";
import type { ExpenseDTO } from "@/lib/types";

describe("Phase 2 & 3 helpers", () => {
  it("advances recurring dates safely with month-end clamping", () => {
    expect(advanceRecurringDate("2026-01-31", "monthly", 31)).toBe("2026-02-28");
    expect(advanceRecurringDate("2024-01-31", "monthly", 31)).toBe("2024-02-29");
    expect(advanceRecurringDate("2026-12-15", "monthly", 15)).toBe("2027-01-15");
    expect(advanceRecurringDate("2026-12-25", "weekly", 25)).toBe("2027-01-01");
    expect(advanceRecurringDate("2026-12-25", "biweekly", 25)).toBe("2027-01-08");
    expect(advanceRecurringDate("2024-02-29", "yearly", 29)).toBe("2025-02-28");
  });

  it("returns a bill to its anchor day after a shorter month", () => {
    const dates = ["2027-01-31"];
    for (let i = 0; i < 4; i++) dates.push(advanceRecurringDate(dates[i], "monthly", 31));
    expect(dates).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
    expect(advanceRecurringDate("2027-02-28", "yearly", 29)).toBe("2028-02-29");
  });

  it("escapes CSV cells and neutralizes formula injection", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(escapeCsvCell('Lunch, "Sukhumvit"')).toBe('"Lunch, ""Sukhumvit"""');

    const mockExpense: ExpenseDTO = {
      id: "exp-1",
      groupId: "grp-1",
      description: "=MALICIOUS",
      originalAmount: "100.00",
      originalCurrency: "THB",
      exchangeRate: "1.000000",
      baseAmount: "100.00",
      baseCurrency: "THB",
      paidBy: "u1",
      paidByName: "Bump",
      splitType: "equal",
      categoryId: "cat-1",
      category: {
        id: "cat-1",
        slug: "food",
        name: "Food & Dining",
        nameTh: "อาหาร",
        icon: "UtensilsCrossed",
        color: "#0F766E",
      },
      expenseDate: "2026-12-31",
      note: "shared, meal",
      hasReceipt: false,
      itemizedData: null,
      createdAt: "2026-12-31T00:00:00.000Z",
      splits: [{ userId: "u1", userName: "Bump", owedAmountBase: "50.00", shareValue: "1.0000" }],
    };

    const csv = buildExpensesCsv([mockExpense]);
    expect(csv.startsWith("\uFEFFDate,Description")).toBe(true);
    expect(csv).toContain("'=MALICIOUS");
    expect(csv).toContain('"shared, meal"');
  });

  it("validates receipt uploads strictly by magic bytes and file size", () => {
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52,
    ]);
    const resPng = validateReceiptUpload({
      buffer: validPng,
      originalName: "../../evil/receipt.png",
    });
    expect(resPng.mimeType).toBe("image/png");
    expect(resPng.sanitizedOriginalName).toBe("receipt.png");
    expect(resPng.storageKey).toMatch(/\.png$/);

    const validJpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    expect(validateReceiptUpload({ buffer: validJpeg, originalName: "slip.jpg" }).mimeType).toBe(
      "image/jpeg"
    );

    const spoofedSvg = Buffer.from(
      "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"
    );
    expect(() =>
      validateReceiptUpload({ buffer: spoofedSvg, originalName: "receipt.png" })
    ).toThrow(/JPEG, PNG or WebP/);

    const oversized = Buffer.alloc(2 * 1024 * 1024 + 1, 0);
    validPng.copy(oversized, 0);
    expect(() => validateReceiptUpload({ buffer: oversized, originalName: "big.png" })).toThrow(
      /under 2 MB/
    );
  });
});
