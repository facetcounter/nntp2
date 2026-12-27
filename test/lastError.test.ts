import assert from "node:assert/strict";
import { test } from "node:test";
import { lastOutcome, outcomeOf } from "../app/web/lastError.ts";

const change = (submittedAt: number, error: Error | null = null) => ({ submittedAt, error });
const full = new Error("the disk is full");

test("of two sets of changes, the one that ran last says its error or its notice, and the other nothing", () => {
  const failed = outcomeOf([change(0), change(1, full)], undefined);
  const worked = outcomeOf([change(2), change(0)], "Taken back.");
  const last = { submittedAt: 2, error: null, notice: "Taken back." };
  assert.deepEqual([lastOutcome(failed, worked), lastOutcome(worked, failed)], [last, last]);
  const later = outcomeOf([change(3, full)], undefined);
  assert.deepEqual(lastOutcome(worked, later), { submittedAt: 3, error: full, notice: undefined });
});
