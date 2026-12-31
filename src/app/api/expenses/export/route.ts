import { NextResponse } from "next/server";
import { z } from "zod";
import { buildExpensesCsv } from "@/lib/csv";
import { currencyCodeSchema, monthSchema } from "@/lib/validators";
import { getGroupExpensesForUser } from "@/lib/workspace-queries";
import { enforceRateLimit, handleApiError, requireUser } from "@/lib/security";

const groupIdQuerySchema = z.string().uuid("Valid groupId is required");
const categoryFilterSchema = z.string().uuid().optional();

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    enforceRateLimit(`expenses:export:${user.id}`, 20, 60_000);

    const { searchParams } = new URL(request.url);
    const groupId = groupIdQuerySchema.parse(searchParams.get("groupId"));
    const monthParam = searchParams.get("month");
    const categoryParam = searchParams.get("categoryId");
    const currencyParam = searchParams.get("currency");
    const searchParam = searchParams.get("search");

    const expenses = await getGroupExpensesForUser({
      userId: user.id,
      groupId,
      month: monthParam ? monthSchema.parse(monthParam) : undefined,
      categoryId: categoryParam ? categoryFilterSchema.parse(categoryParam) : undefined,
      currency: currencyParam ? currencyCodeSchema.parse(currencyParam) : undefined,
      search: searchParam ? searchParam.slice(0, 80) : undefined,
    });

    const csv = buildExpensesCsv(expenses);
    const suffix = monthParam ? monthSchema.parse(monthParam) : "all";

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="harn-kan-expenses-${suffix}.csv"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
