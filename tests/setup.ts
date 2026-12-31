import { vi } from "vitest";

vi.mock("@/db", async () => {
  const { testDb } = await import("./api/test-db");
  return { getDb: () => testDb };
});
vi.mock("@/lib/auth", async () => {
  const { getSession } = await import("./api/session");
  return { auth: async () => getSession() };
});
vi.mock("@/lib/language", () => ({ getLanguage: async () => "en" }));
