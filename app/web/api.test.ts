/** What a call sends to the server, and what it makes of the answer. Every other test replaces `api.ts`. */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "./api.ts";

const fetched = vi.fn<typeof fetch>();
beforeEach(() => vi.stubGlobal("fetch", fetched));
afterEach(() => vi.unstubAllGlobals());

test("an answer is what the server sent", async () => {
  fetched.mockResolvedValue(Response.json({ threads: [] }));
  expect(await api.feed()).toEqual({ threads: [] });
  expect(fetched).toHaveBeenCalledExactlyOnceWith("/api/feed/show", { method: "GET" });
});

test("an answer that refuses is an error, with the reason the server gives", async () => {
  fetched.mockResolvedValue(Response.json({ error: "the disk is full" }, { status: 400 }));
  await expect(api.post({ text: "Hello", images: [] })).rejects.toThrow("the disk is full");
});

test("a refusal with no reason is an error that says what kind it is", async () => {
  fetched.mockResolvedValue(Response.json({}, { status: 500, statusText: "Internal Server Error" }));
  await expect(api.feed()).rejects.toThrow("Internal Server Error");
});

test.each([
  ["publish", () => api.publish("seen"), "repository/publish", { confirm: true, shown: "seen" }],
  ["publishProfile", () => api.publishProfile(), "repository/publish", { confirm: true, only: "profile" }],
  ["publishMemory", () => api.publishMemory(), "repository/publish", { confirm: true, only: "memory" }],
  ["discard", () => api.discard("seen"), "repository/discard", { confirm: true, shown: "seen" }],
  ["limitPrivateImages", () => api.limitPrivateImages(1_000_000), "repository/set", { privateImageBytes: 1_000_000 }],
  ["joinPlace", () => api.joinPlace("a code"), "repository/join", { code: "a code" }],
  ["disconnect", () => api.disconnect("brian"), "connection/remove", { name: "brian" }],
])("%s sends all that the server needs", async (_, send, route, body) => {
  fetched.mockResolvedValue(Response.json({}));
  await send();
  expect(fetched).toHaveBeenCalledExactlyOnceWith(`/api/${route}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: expect.any(String) as string,
  });
  expect(JSON.parse(fetched.mock.calls[0]![1]!.body as string)).toEqual(body);
});
