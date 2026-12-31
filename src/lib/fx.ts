import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { exchangeRates } from "@/db/schema";
import { isSupportedCurrency } from "./currencies";
import { LocalizedError } from "./i18n";

export interface FxRateResult {
  from: string;
  to: string;
  date: string;
  rate: string;
  source: "identity" | "cache" | "frankfurter";
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function getExchangeRate(
  fromRaw: string,
  toRaw: string,
  dateRaw: string
): Promise<FxRateResult> {
  const from = fromRaw.toUpperCase();
  const to = toRaw.toUpperCase();

  if (!isSupportedCurrency(from) || !isSupportedCurrency(to)) {
    throw new LocalizedError("ไม่รองรับสกุลเงินนี้", "This currency isn't supported");
  }
  if (!DATE_RE.test(dateRaw)) {
    throw new Error("Invalid date format (expected YYYY-MM-DD).");
  }

  if (from === to) {
    return { from, to, date: dateRaw, rate: "1.000000", source: "identity" };
  }

  const db = getDb();
  const cached = await db
    .select({ rate: exchangeRates.rate, rateDate: exchangeRates.rateDate })
    .from(exchangeRates)
    .where(
      and(
        eq(exchangeRates.rateDate, dateRaw),
        eq(exchangeRates.fromCurrency, from),
        eq(exchangeRates.toCurrency, to)
      )
    )
    .limit(1);

  if (cached.length > 0) {
    return {
      from,
      to,
      date: cached[0].rateDate,
      rate: Number(cached[0].rate).toFixed(6),
      source: "cache",
    };
  }

  // Fetch historical ECB rate via Frankfurter (strictly using hardcoded origin + validated params).
  const queryDate = encodeURIComponent(dateRaw);
  const queryFrom = encodeURIComponent(from);
  const queryTo = encodeURIComponent(to);

  let response = await fetch(
    `https://api.frankfurter.dev/v1/${queryDate}?base=${queryFrom}&symbols=${queryTo}`,
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    response = await fetch(
      `https://api.frankfurter.dev/v1/latest?base=${queryFrom}&symbols=${queryTo}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
      }
    );
  }

  if (!response.ok) {
    throw new LocalizedError(
      "ดึงเรตไม่ได้ตอนนี้ ใส่เรตเองได้",
      "Can't get the rate right now. You can type it in"
    );
  }

  const payload = (await response.json()) as {
    date?: string;
    rates?: Record<string, number>;
  };

  const fetchedRate = payload.rates?.[to];
  if (typeof fetchedRate !== "number" || !Number.isFinite(fetchedRate) || fetchedRate <= 0) {
    throw new LocalizedError(`ไม่มีเรต ${from} เป็น ${to}`, `There is no ${from} to ${to} rate`);
  }

  const rateStr = fetchedRate.toFixed(6);

  await db
    .insert(exchangeRates)
    .values({
      rateDate: dateRaw,
      fromCurrency: from,
      toCurrency: to,
      rate: rateStr,
    })
    .onConflictDoNothing();

  return {
    from,
    to,
    date: dateRaw,
    rate: rateStr,
    source: "frankfurter",
  };
}
