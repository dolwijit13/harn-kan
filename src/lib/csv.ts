import type { ExpenseDTO } from "./types";

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Escape a single CSV cell per RFC 4180 and neutralize spreadsheet formula injection.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  if (safe.includes(",") || safe.includes('"') || safe.includes("\n") || safe.includes("\r")) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildExpensesCsv(expenses: ExpenseDTO[]): string {
  const headers = [
    "Date",
    "Description",
    "Category",
    "Paid By",
    "Original Amount",
    "Original Currency",
    "FX Rate",
    "Base Amount",
    "Base Currency",
    "Split Type",
    "Splits",
    "Note",
  ];

  const rows = expenses.map((e) => {
    const splitsSummary = e.splits
      .map((s) => `${s.userName ?? s.userId}:${s.owedAmountBase}`)
      .join(" | ");

    return [
      escapeCsvCell(e.expenseDate),
      escapeCsvCell(e.description),
      escapeCsvCell(`${e.category.nameTh} (${e.category.name})`),
      escapeCsvCell(e.paidByName ?? e.paidBy),
      escapeCsvCell(e.originalAmount),
      escapeCsvCell(e.originalCurrency),
      escapeCsvCell(e.exchangeRate),
      escapeCsvCell(e.baseAmount),
      escapeCsvCell(e.baseCurrency),
      escapeCsvCell(e.splitType),
      escapeCsvCell(splitsSummary),
      escapeCsvCell(e.note ?? ""),
    ].join(",");
  });

  // Prepend UTF-8 BOM so Thai text opens cleanly in Excel.
  return `\uFEFF${[headers.join(","), ...rows].join("\r\n")}\r\n`;
}
