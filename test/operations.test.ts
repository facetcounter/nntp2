import assert from "node:assert/strict";
import { test } from "node:test";
import { type Operation, withOperation } from "../app/web/operations.ts";

const op = (id: number, state: Operation["state"]): Operation => ({ id, state, text: `${id} ${state}`, at: id });

/** The texts after each of `steps`, in order. */
const after = (...steps: Operation[]) => steps.reduce<readonly Operation[]>(withOperation, []).map((o) => o.text);

test("what is running comes first, then the latest result", () => {
  assert.deepEqual(after(op(1, "running"), op(2, "running"), op(2, "done")), ["1 running", "2 done"]);
  assert.deepEqual(after(op(1, "running"), op(2, "running"), op(2, "done"), op(1, "failed")), ["1 failed", "2 done"]);
});

test("one takes the place of the last of its kind, so fetches push nothing else off", () => {
  const one = (id: number, state: Operation["state"], kind: string) => ({ ...op(id, state), one: kind });
  const fetched = (id: number) => [
    one(id, "running", "fetch"),
    one(id + 1, "running", "groups"),
    one(id, "done", "fetch"),
    one(id + 1, "done", "groups"),
  ];
  const all = [op(1, "failed"), ...fetched(2), ...fetched(4), ...fetched(6)];
  for (let n = 1; n <= all.length; n++) assert.ok(after(...all.slice(0, n)).includes("1 failed"), `after ${n}`);
  assert.deepEqual(after(...all), ["7 done", "6 done", "1 failed"]);
  const two = [one(1, "running", "fetch"), one(2, "running", "fetch")];
  assert.deepEqual(after(...two), ["2 running", "1 running"], "one that runs stays");
});

test("a warning that stays is there until the next result of a change like it", () => {
  const save = (id: number, state: Operation["state"]) => ({ ...op(id, state), stays: true as const });
  const publishes = (id: number) => [op(id, "running"), op(id, "done")];
  const rest = [...publishes(2), ...publishes(3), ...publishes(4), ...publishes(5)];
  for (let n = 0; n <= rest.length; n++) assert.ok(after(save(1, "partly"), ...rest.slice(0, n)).includes("1 partly"));
  assert.deepEqual(after(save(1, "partly"), ...rest), ["5 done", "4 done", "3 done", "1 partly"]);
  assert.ok(
    !after(save(1, "partly"), ...rest, save(6, "done")).includes("1 partly"),
    "the next save had nothing to say",
  );
  assert.ok(!after(save(1, "partly"), ...rest, save(6, "partly")).includes("1 partly"), "the next has its own");
  assert.ok(after(save(1, "partly"), ...rest, save(6, "failed")).includes("1 partly"), "nothing was saved");
  assert.ok(!after(save(1, "done"), ...rest).includes("1 done"), "one with nothing to heed goes as any other");
});

test("three are kept, and one that is running is never dropped", () => {
  const done = [1, 2, 3, 4].map((id) => op(id, "done"));
  assert.deepEqual(after(...done), ["4 done", "3 done", "2 done"]);
  const running = [5, 6, 7, 8].map((id) => op(id, "running"));
  assert.deepEqual(after(...done, ...running), ["8 running", "7 running", "6 running", "5 running"]);
});
