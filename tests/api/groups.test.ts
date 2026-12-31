import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as leave } from "@/app/api/groups/[groupId]/leave/route";
import { PATCH } from "@/app/api/groups/[groupId]/route";
import { POST as join } from "@/app/api/groups/join/route";
import { POST as addSettlement } from "@/app/api/settlements/route";
import { addGroup, addUser, call, prepareDatabase, readGroup } from "./support";
import { signIn } from "./session";

let mint: string;
let fah: string;
let group: { id: string; inviteCode: string };

beforeAll(prepareDatabase);

beforeEach(async () => {
  [mint, fah] = [await addUser("Mint"), await addUser("Fah")];
  group = await addGroup(mint, fah);
  signIn(mint);
});

const addTransfer = () =>
  call(addSettlement, {
    body: { groupId: group.id, fromUserId: mint, toUserId: fah, amountBase: "80.00" },
  });

const setCurrency = (defaultCurrency: string) =>
  call(PATCH, { method: "PATCH", params: { groupId: group.id }, body: { defaultCurrency } });

describe("invites", () => {
  it("adds a person once, also when they join twice", async () => {
    signIn(await addUser("Ton"));
    const body = { inviteCode: group.inviteCode };
    expect((await call(join, { body })).status).toBe(200);
    expect((await call(join, { body })).status).toBe(200);
    expect((await readGroup(group.id)).members).toHaveLength(3);
  });

  it("refuses an unknown code", async () => {
    expect((await call(join, { body: { inviteCode: crypto.randomUUID() } })).status).toBe(404);
  });
});

describe("group currency", () => {
  it("can change while the group is empty", async () => {
    expect((await setCurrency("JPY")).status).toBe(200);
    expect((await readGroup(group.id)).defaultCurrency).toBe("JPY");
  });

  it("can't change after the first transfer", async () => {
    await addTransfer();
    expect((await setCurrency("JPY")).status).toBe(409);
    expect((await readGroup(group.id)).defaultCurrency).toBe("THB");
  });
});

describe("leaving a group", () => {
  it("is refused while the person has a balance", async () => {
    await addTransfer();
    expect((await call(leave, { params: { groupId: group.id } })).status).toBe(409);
  });

  it("makes the next member the owner", async () => {
    expect((await call(leave, { params: { groupId: group.id } })).status).toBe(200);
    signIn(fah);
    const { members } = await readGroup(group.id);
    expect(members.map(({ id, role }) => ({ id, role }))).toEqual([{ id: fah, role: "owner" }]);
  });
});
