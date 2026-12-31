import * as schema from "@/db/schema";
import { ensureDefaultCategories } from "@/db/seed";
import { GET as getGroup } from "@/app/api/groups/[groupId]/route";
import { GET as listGroups } from "@/app/api/groups/route";
import { createTables, testDb } from "./test-db";
import type { GroupDetailDTO, GroupSummaryDTO } from "@/lib/types";

/** Creates the tables and the default categories. */
export async function prepareDatabase(): Promise<void> {
  await createTables();
  await ensureDefaultCategories();
}

export async function addUser(name: string): Promise<string> {
  const [user] = await testDb
    .insert(schema.users)
    .values({ name, email: `${crypto.randomUUID()}@test.local` })
    .returning();
  return user.id;
}

/** Saves a THB group whose first member is the owner, and returns its id and invite code. */
export async function addGroup(...memberIds: string[]) {
  const [group] = await testDb
    .insert(schema.groups)
    .values({
      name: "Home",
      type: "group",
      defaultCurrency: "THB",
      inviteCode: crypto.randomUUID(),
      createdBy: memberIds[0],
    })
    .returning();
  await testDb.insert(schema.groupMembers).values(
    memberIds.map((userId, index) => ({
      groupId: group.id,
      userId,
      role: index === 0 ? ("owner" as const) : ("member" as const),
      joinedAt: new Date(2027, 0, index + 1),
    }))
  );
  return { id: group.id, inviteCode: group.inviteCode };
}

export async function getCategoryId(slug: string): Promise<string> {
  const rows = await testDb.select().from(schema.categories);
  return rows.find((row) => row.slug === slug)!.id;
}

/** Calls a route handler as the signed-in user, and returns its status and JSON body. */
export async function call<P>(
  handler: (request: Request, context: { params: Promise<P> }) => Promise<Response>,
  {
    method = "POST",
    path = "/",
    params,
    body,
    headers,
  }: {
    method?: string;
    path?: string;
    params?: P;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
) {
  const request = new Request(`http://test.local${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await handler(request, { params: Promise.resolve(params as P) });
  return { status: response.status, body: await response.json() };
}

export async function readGroup(groupId: string): Promise<GroupDetailDTO> {
  const { body } = await call(getGroup, { method: "GET", params: { groupId } });
  return body;
}

/** Returns the balance of the signed-in user, after a check that the list and the page agree. */
export async function readBalance(groupId: string): Promise<number> {
  const { body } = await call(listGroups, { method: "GET" });
  const listed = (body.groups as GroupSummaryDTO[]).find((group) => group.id === groupId);
  const detail = await readGroup(groupId);
  if (listed?.myNetBalanceCents !== detail.myNetBalanceCents) {
    throw new Error(
      `The list has ${listed?.myNetBalanceCents} and the group page has ${detail.myNetBalanceCents}`
    );
  }
  return detail.myNetBalanceCents;
}
