import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE, PATCH } from "@/app/api/expenses/[expenseId]/route";
import { GET, POST } from "@/app/api/expenses/route";
import { POST as addTransfer } from "@/app/api/settlements/route";
import {
  addGroup,
  addUser,
  call,
  prepareDatabase,
  getCategoryId,
  readBalance,
  readGroup,
} from "./support";
import { signIn } from "./session";

let mint: string;
let fah: string;
let outsider: string;
let groupId: string;
let food: string;

beforeAll(async () => {
  await prepareDatabase();
  food = await getCategoryId("food");
});

beforeEach(async () => {
  [mint, fah, outsider] = [await addUser("Mint"), await addUser("Fah"), await addUser("Ton")];
  groupId = (await addGroup(mint, fah)).id;
  signIn(mint);
});

function expense(changes: Record<string, unknown> = {}) {
  return {
    groupId,
    description: "Dinner",
    originalAmount: "100.00",
    originalCurrency: "THB",
    paidBy: mint,
    splitType: "equal",
    categoryId: food,
    expenseDate: "2027-01-01",
    participants: [{ userId: mint }, { userId: fah }],
    ...changes,
  };
}

async function addExpense(changes?: Record<string, unknown>): Promise<string> {
  const { status, body } = await call(POST, { body: expense(changes) });
  expect(status).toBe(201);
  return body.id;
}

async function readExpenses() {
  const { body } = await call(GET, { method: "GET", path: `/?groupId=${groupId}` });
  return body.expenses;
}

describe("saving an expense", () => {
  it("gives the payer what the others owe", async () => {
    await addExpense();
    expect(await readBalance(groupId)).toBe(5000);
    signIn(fah);
    expect(await readBalance(groupId)).toBe(-5000);
  });

  it("counts only in its own group", async () => {
    const { id: otherId } = await addGroup(mint, fah);
    await addExpense();
    await call(addTransfer, {
      body: { groupId, fromUserId: fah, toUserId: mint, amountBase: "10.00" },
    });
    expect(await readBalance(otherId)).toBe(0);
    expect(await readBalance(groupId)).toBe(4000);
  });

  it("replaces the splits on an edit", async () => {
    const expenseId = await addExpense();
    const { status } = await call(PATCH, {
      method: "PATCH",
      params: { expenseId },
      body: expense({ originalAmount: "300.00", paidBy: fah }),
    });
    expect(status).toBe(200);
    expect(await readBalance(groupId)).toBe(-15000);
    const [saved] = await readExpenses();
    expect(saved.splits).toHaveLength(2);
  });

  it("keeps the old amounts when an edit has splits that don't add up", async () => {
    const expenseId = await addExpense();
    const { status } = await call(PATCH, {
      method: "PATCH",
      params: { expenseId },
      body: expense({
        splitType: "exact",
        participants: [
          { userId: mint, value: "1.00" },
          { userId: fah, value: "1.00" },
        ],
      }),
    });
    expect(status).toBe(400);
    expect(await readBalance(groupId)).toBe(5000);
  });

  it("takes a deleted expense out of the list and the balance", async () => {
    const expenseId = await addExpense();
    const remove = () => call(DELETE, { method: "DELETE", params: { expenseId } });
    expect((await remove()).status).toBe(200);
    expect(await readExpenses()).toEqual([]);
    expect(await readBalance(groupId)).toBe(0);
    expect((await remove()).status).toBe(404);
  });
});

describe("access to expenses", () => {
  it("refuses a user outside the group", async () => {
    const expenseId = await addExpense();
    signIn(outsider);
    const params = { expenseId };
    const results = await Promise.all([
      call(GET, { method: "GET", path: `/?groupId=${groupId}` }),
      call(POST, { body: expense() }),
      call(PATCH, { method: "PATCH", params, body: expense() }),
      call(DELETE, { method: "DELETE", params }),
    ]);
    expect(results.map((result) => result.status)).toEqual([403, 403, 403, 403]);
    signIn(mint);
    expect(await readBalance(groupId)).toBe(5000);
  });

  it.each([
    ["payer", () => ({ paidBy: outsider })],
    ["participant", () => ({ participants: [{ userId: mint }, { userId: outsider }] })],
  ])("refuses a %s outside the group", async (_role, changes) => {
    expect((await call(POST, { body: expense(changes()) })).status).toBe(400);
    expect(await readExpenses()).toEqual([]);
  });

  it("refuses a visitor who isn't signed in", async () => {
    signIn(null);
    expect((await call(POST, { body: expense() })).status).toBe(401);
  });

  it("refuses a request from another site", async () => {
    const headers = { host: "test.local", origin: "https://evil.example" };
    expect((await call(POST, { body: expense(), headers })).status).toBe(403);
  });
});

describe("learned categories", () => {
  it("lists the newest category of each description, without Other and deleted expenses", async () => {
    const travel = await getCategoryId("travel");
    const editedId = await addExpense({ description: "Zorblax", categoryId: food });
    await addExpense({ description: "Zorblax", categoryId: food });
    await call(PATCH, {
      method: "PATCH",
      params: { expenseId: editedId },
      body: expense({ description: "Zorblax", categoryId: travel }),
    });
    await addExpense({ description: "Mystery", categoryId: await getCategoryId("other") });
    const expenseId = await addExpense({ description: "Gone" });
    await call(DELETE, { method: "DELETE", params: { expenseId } });

    const { pastCategories } = await readGroup(groupId);
    expect(pastCategories).toEqual([{ description: "Zorblax", categoryId: travel }]);
  });
});
