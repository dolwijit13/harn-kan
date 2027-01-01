import { afterEach, describe, expect, it, vi } from "vitest";
import { errorText } from "@/lib/i18n";
import { sendRequest } from "@/lib/request";

const send = () => sendRequest("GET", "/api/me", { th: "ไม่สำเร็จ", en: "Failed" });
const respond = (body: string, status: number) =>
  vi.stubGlobal("fetch", async () => new Response(body, { status }));

afterEach(() => vi.unstubAllGlobals());

describe("sendRequest", () => {
  it("returns the JSON of a response", async () => {
    respond('{"id":"a"}', 200);
    expect(await send()).toEqual({ id: "a" });
  });

  it.each([
    ["the server's message", '{"error":"Not yours"}', "Not yours"],
    ["the fallback text for a page that isn't JSON", "<html>", "ไม่สำเร็จ"],
  ])("throws %s", async (_case, body, text) => {
    respond(body, 500);
    const err = await send().catch((e: unknown) => e);
    expect(errorText(err, "th")).toBe(text);
  });
});
