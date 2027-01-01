import { useEffect, useRef, useState } from "react";
import type { ExpenseDTO } from "@/lib/types";

/**
 * Keeps the rate from the expense currency to the group currency.
 * A new currency or date looks the rate up, except when both match the expense being edited.
 */
export function useExchangeRate({
  currency,
  baseCurrency,
  date,
  editingExpense,
}: {
  currency: string;
  baseCurrency: string;
  date: string;
  editingExpense: ExpenseDTO | null;
}) {
  const [rate, setRate] = useState("");
  const [isManual, setIsManual] = useState(false);
  const [loading, setLoading] = useState(false);
  const lookups = useRef(0);

  /** Sets the rate and drops the result of any lookup still running. */
  const applyRate = (next: string, manual: boolean) => {
    lookups.current += 1;
    setLoading(false);
    setRate(next);
    setIsManual(manual);
  };

  const lookUp = async () => {
    applyRate("", false);
    const lookup = lookups.current;
    setLoading(true);
    let found = "";
    try {
      const params = new URLSearchParams({ from: currency, to: baseCurrency, date });
      const res = await fetch(`/api/fx?${params.toString()}`, { cache: "no-store" });
      if (res.ok) found = ((await res.json()) as { rate: string }).rate;
    } catch {
      // The empty rate asks the member to type one.
    }
    if (lookup === lookups.current) applyRate(found, false);
  };

  useEffect(() => {
    if (currency === baseCurrency) {
      applyRate("1.000000", false);
    } else if (
      editingExpense?.originalCurrency === currency &&
      editingExpense.expenseDate === date
    ) {
      applyRate(Number(editingExpense.exchangeRate).toFixed(6), true);
    } else {
      void lookUp();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currency, baseCurrency, date]);

  return { rate, isManual, loading, typeRate: (next: string) => applyRate(next, true), lookUp };
}
