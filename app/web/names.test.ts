import { expect, test, vi } from "vitest";
import { connectionName, shortAddress, shortKey } from "./names.ts";
import { BRIAN, connection } from "./testing.tsx";

vi.mock("./api.ts");

test("a short key is the start and the end of the key", () => {
  expect(shortKey(`01234567${"a".repeat(52)}cdef`)).toBe("01234567…cdef");
});

test.each([
  ["https://github.com/philLapsley/philLapsley-nntp2.git", "github.com/philLapsley/philLapsley-nntp2"],
  ["https://codeberg.org/phil/nntp2", "codeberg.org/phil/nntp2"],
  ["files+https://pub.example.com/", "pub.example.com"],
  ["/srv/git/phil.git", "/srv/git/phil.git"],
])("the address %s is short as %s", (address, short) => {
  expect(shortAddress(address)).toBe(short);
});

test("a connection is called by its alias, else the handle recorded, else the start of its key", () => {
  const view = connection(BRIAN, "brian", {
    // What a profile claims is never the name.
    profile: { publicKey: BRIAN, handle: "someone-else", updated: "", connections: [], bio: "", format: 1, others: [] },
  });
  const unnamed = connection(BRIAN).connection;
  expect(connectionName({ ...view, connection: { ...view.connection, handle: "brianKantor" } })).toBe("brian");
  expect(connectionName({ ...view, connection: { ...unnamed, handle: "brianKantor" } })).toBe("brianKantor");
  expect(connectionName({ ...view, connection: unnamed })).toBe("bbbbbbbb…bbbb");
});
