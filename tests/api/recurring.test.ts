import { beforeAll, describe, expect, it } from "vitest";
import { POST as addBill } from "@/app/api/recurring/route";
import { processDueRecurringExpenses } from "@/lib/recurring";
import { addGroup, addUser, call, prepareDatabase, getCategoryId, readBalance } from "./support";
import { signIn } from "./session";

beforeAll(prepareDatabase);

describe("processDueRecurringExpenses", () => {
  it("records a due bill once when two runs overlap", async () => {
    const [mint, fah] = [await addUser("Mint"), await addUser("Fah")];
    const { id: groupId } = await addGroup(mint, fah);
    signIn(mint);
    const { status } = await call(addBill, {
      body: {
        groupId,
        description: "Rent",
        originalAmount: "200.00",
        originalCurrency: "THB",
        paidBy: mint,
        splitType: "equal",
        participants: [{ userId: mint }, { userId: fah }],
        categoryId: await getCategoryId("housing"),
        frequency: "monthly",
        nextRunDate: "2027-01-31",
      },
    });
    expect(status).toBe(201);

    const run = (asOfDate: string) => processDueRecurringExpenses({ groupId, asOfDate });
    expect((await run("2027-01-30")).createdCount).toBe(0);
    const runs = await Promise.all([run("2027-01-31"), run("2027-01-31")]);
    expect(runs.map((r) => r.createdCount).sort()).toEqual([0, 1]);
    expect(await readBalance(groupId)).toBe(10000);
    expect((await run("2027-02-27")).createdCount).toBe(0);
    expect((await run("2027-02-28")).createdCount).toBe(1);
  });
});
