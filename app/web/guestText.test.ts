import { expect, test, vi } from "vitest";
import { aboutBucket, changesText, placeOf } from "./guestText.ts";

vi.mock("./api.ts");

const AWS = { host: "aws", bucket: "phils", region: "eu-west-1" } as const;
const B2 = { host: "backblaze", bucket: "phils" } as const;

test.each([
  [{ at: AWS, signIn: "aws-profile:work" }, 2, "Amazon S3, eu-west-1, profile work, 2 guests"],
  [{ at: AWS }, 1, "Amazon S3, eu-west-1, a pasted key, 1 guest"],
  [{ at: B2, signIn: "aws-profile:b2" }, 2, "Backblaze B2, profile b2, 2 guests"],
  [{ at: B2 }, 0, "Backblaze B2, a pasted key, 0 guests"],
  [{ at: B2 }, undefined, "Backblaze B2, a pasted key, guests not known yet"],
])("a bucket says its host, its region, its sign-in and its guests", (bucket, count, text) => {
  expect(aboutBucket(bucket, count)).toBe(text);
});

test("two buckets of one name are told apart by the host", () => {
  expect([AWS, B2].map(placeOf)).toEqual(["phils at Amazon S3", "phils at Backblaze B2"]);
});

const NONE = { since: "2026-12-30T12:00:00Z", added: 0, gone: 0, ended: 0, renewed: 0 };
test.each([
  [{ added: 1 }, "1 guest is new since December 30, 2026."],
  [{ added: 3 }, "3 guests are new since December 30, 2026."],
  [{ gone: 1 }, "1 guest is gone since December 30, 2026."],
  [{ gone: 2 }, "2 guests are gone since December 30, 2026."],
  [{ added: 1, gone: 1 }, "1 guest is new since December 30, 2026, and 1 is gone."],
  [{ added: 1, gone: 2 }, "1 guest is new since December 30, 2026, and 2 are gone."],
  [{ added: 3, gone: 1 }, "3 guests are new since December 30, 2026, and 1 is gone."],
  [{ added: 3, gone: 2 }, "3 guests are new since December 30, 2026, and 2 are gone."],
  [{ ended: 1 }, "The code of 1 guest has ended since December 30, 2026."],
  [{ ended: 2 }, "The codes of 2 guests have ended since December 30, 2026."],
  [{ renewed: 1 }, "1 guest has a new code since December 30, 2026."],
  [{ renewed: 2 }, "2 guests have new codes since December 30, 2026."],
  [
    { added: 1, ended: 1, renewed: 2 },
    "1 guest is new since December 30, 2026. The code of 1 guest has ended since December 30, 2026. 2 guests have new codes since December 30, 2026.",
  ],
])("what changed is said in whole sentences: %o", (counts, text) => {
  expect(changesText({ ...NONE, ...counts })).toBe(text);
});
