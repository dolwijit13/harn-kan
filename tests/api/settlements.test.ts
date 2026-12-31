import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as leaveGroup } from "@/app/api/groups/[groupId]/leave/route";
import { DELETE } from "@/app/api/settlements/[settlementId]/route";
import { GET, POST } from "@/app/api/settlements/route";
import { addGroup, addUser, call, prepareDatabase, readBalance } from "./support";
import { signIn } from "./session";

let mint: string;
let fah: string;
let ton: string;
let groupId: string;

beforeAll(prepareDatabase);

beforeEach(async () => {
  [mint, fah, ton] = [await addUser("Mint"), await addUser("Fah"), await addUser("Ton")];
  groupId = (await addGroup(mint, fah, ton)).id;
  signIn(mint);
});

/** Saves a transfer from Mint to Fah, recorded by the signed-in user. */
async function addTransfer(): Promise<string> {
  const { status, body } = await call(POST, {
    body: { groupId, fromUserId: mint, toUserId: fah, amountBase: "80.00" },
  });
  expect(status).toBe(201);
  return body.id;
}

const undo = (settlementId: string) => call(DELETE, { method: "DELETE", params: { settlementId } });

describe("transfers", () => {
  it("counts at once for both people", async () => {
    await addTransfer();
    expect(await readBalance(groupId)).toBe(8000);
    signIn(fah);
    expect(await readBalance(groupId)).toBe(-8000);
  });

  it("refuses a receiver outside the group", async () => {
    const { status } = await call(POST, {
      body: { groupId, fromUserId: mint, toUserId: await addUser("Mew"), amountBase: "80.00" },
    });
    expect(status).toBe(400);
  });

  it.each([
    ["receiver", () => fah],
    ["recorder", () => ton],
  ])("lets the %s undo it, which brings the debt back", async (_role, userId) => {
    signIn(ton);
    const settlementId = await addTransfer();
    signIn(userId());
    expect((await undo(settlementId)).status).toBe(200);
    expect((await undo(settlementId)).status).toBe(404);
    const { body } = await call(GET, { method: "GET", path: `/?groupId=${groupId}` });
    expect(body.settlements).toEqual([]);
    signIn(mint);
    expect(await readBalance(groupId)).toBe(0);
  });

  it("refuses an undo from anyone else", async () => {
    const settlementId = await addTransfer();
    signIn(ton);
    expect((await undo(settlementId)).status).toBe(403);
    signIn(await addUser("Mew"));
    expect((await undo(settlementId)).status).toBe(403);
    signIn(mint);
    expect(await readBalance(groupId)).toBe(8000);
  });

  it("refuses an undo after one of the two has left the group", async () => {
    const settlementId = await addTransfer();
    await call(POST, { body: { groupId, fromUserId: fah, toUserId: mint, amountBase: "80.00" } });
    signIn(fah);
    expect((await call(leaveGroup, { params: { groupId } })).status).toBe(200);
    signIn(mint);
    expect((await undo(settlementId)).status).toBe(409);
  });
});
