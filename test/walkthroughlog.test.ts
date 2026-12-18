import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import {
  type Call,
  headings,
  mismatches,
  newLogFile,
  RunLog,
  type RunRecord,
  scenariosIn,
  summary,
} from "../scripts/walkthrough-log.ts";
import { tempDir } from "./helpers.ts";

const DOCUMENT = `# Feature walkthrough

## What people can do

## 1. Everyone publishes their profile

Do this once.

## 2. Phil posts, and Brian follows Phil

## 3. Phil moves to another place

Only by hand: \`npm run walkthrough\` does not run this one.

## From the command line
`;

test("the headings give each scenario's number and title, and whether it is done only by hand", () => {
  assert.deepEqual(headings(DOCUMENT), [
    { number: 1, title: "Everyone publishes their profile", byHand: false },
    { number: 2, title: "Phil posts, and Brian follows Phil", byHand: false },
    { number: 3, title: "Phil moves to another place", byHand: true },
  ]);
});

test("the calls of scenario() are read from the script", () => {
  const source = `await scenario(1, "Everyone publishes their profile");
    async function scenario(number: number, title: string) {}
    await scenario(36, "facetcounter-test sees Phil's answer to Brian in \\"its\\" thread");`;
  assert.deepEqual(scenariosIn(source), [
    { number: 1, title: "Everyone publishes their profile" },
    { number: 36, title: 'facetcounter-test sees Phil\'s answer to Brian in "its" thread' },
  ]);
});

test("a scenario that is not a heading, or has another title, is refused by name", () => {
  const all = headings(DOCUMENT);
  assert.deepEqual(
    mismatches(all, [
      { number: 1, title: "Everyone publishes their profile" },
      { number: 2, title: "Phil posts" },
      { number: 4, title: "Brian goes away" },
    ]),
    [
      'scenario 2 is "Phil posts, and Brian follows Phil" in docs/walkthrough.md, not "Phil posts"',
      'scenario 4 "Brian goes away" is not a heading in docs/walkthrough.md',
    ],
  );
});

test("a heading with no scenario() is named, unless it is done only by hand, and so is one named twice", () => {
  const all = headings(DOCUMENT);
  const first = { number: 1, title: "Everyone publishes their profile" };
  assert.deepEqual(mismatches(all, [first]), [
    "2. Phil posts, and Brian follows Phil has no scenario(2, …) in scripts/walkthrough.ts",
  ]);
  assert.deepEqual(mismatches(all, [first, { number: 2, title: "Phil posts, and Brian follows Phil" }, first]), [
    "scenario 1 is named twice",
  ]);
});

test("the walkthrough names every scenario of docs/walkthrough.md that it runs, as the document does", () => {
  const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
  assert.deepEqual(mismatches(headings(read("docs/walkthrough.md")), scenariosIn(read("scripts/walkthrough.ts"))), []);
});

/** A clock that the test moves on by hand, in seconds. */
function clock(): { now: () => number; pass: (seconds: number) => void } {
  let at = Date.parse("2026-12-17T09:15:00.250Z");
  return { now: () => at, pass: (seconds) => (at += seconds * 1000) };
}

const call = (who: string, route: string, seconds: number): Call => ({ who, route, seconds });

test("the log has each scenario's seconds, its checks, and its calls added up by route", () => {
  const { now, pass } = clock();
  const log = new RunLog({ branch: "walkthrough-log-build", commit: "abc123", smoke: true }, now);
  pass(12.34);
  log.begin(2, "Phil posts, and Brian follows Phil", []);
  log.check("2 Brian sees Phil's post", true);
  pass(30.06);
  log.begin(3, "Brian responds, and Phil sees it", [
    call("philLapsley", "repository/publish", 4),
    call("brianKantor", "connection/pull", 1.5),
    call("brianKantor", "repository/publish", 2.0004),
  ]);
  log.check("3 Phil sees the reply", false);
  pass(5);
  log.end([]);
  log.check("brianKantor: no errors in the page", true);
  pass(3);

  const running = log.record();
  assert.equal(running.result, "running");
  assert.equal(running.after, null);

  log.finish("failed");
  const record = log.record();
  assert.deepEqual(
    { ...record, scenarios: undefined },
    {
      started: "2026-12-17T09:15:00Z",
      branch: "walkthrough-log-build",
      commit: "abc123",
      smoke: true,
      result: "failed",
      seconds: 50.4,
      before: 12.3,
      after: 3,
      passed: 1,
      failed: [],
      scenarios: undefined,
    },
  );
  const [two, three] = record.scenarios;
  assert.deepEqual(two, {
    number: 2,
    title: "Phil posts, and Brian follows Phil",
    seconds: 30.1,
    passed: 1,
    failed: [],
    routes: [
      { route: "repository/publish", calls: 2, seconds: 6 },
      { route: "connection/pull", calls: 1, seconds: 1.5 },
    ],
    calls: [
      call("philLapsley", "repository/publish", 4),
      call("brianKantor", "connection/pull", 1.5),
      call("brianKantor", "repository/publish", 2),
    ],
  });
  assert.deepEqual(three, {
    number: 3,
    title: "Brian responds, and Phil sees it",
    seconds: 5,
    passed: 0,
    failed: ["3 Phil sees the reply"],
    routes: [],
    calls: [],
  });
});

test("a run that is stopped keeps the scenario it was in", () => {
  const { now, pass } = clock();
  const log = new RunLog({ branch: "b", commit: "c", smoke: false }, now);
  log.begin(4, "facetcounter-test finds the conversation", []);
  pass(2);
  assert.equal(log.record().scenarios[0]?.seconds, 2);
  log.finish("stopped");
  assert.equal(log.record().result, "stopped");
  assert.equal(log.record().scenarios.length, 1);
});

test("two runs in one second get two files, named for when they started", () => {
  const dir = path.join(tempDir("walkthrough-log"), "runs");
  const started = new Date("2026-12-17T09:15:00.250Z");
  const first = newLogFile(dir, started);
  const second = newLogFile(dir, new Date("2026-12-17T09:15:00.900Z"));
  assert.equal(path.basename(first), "20261217T091500Z.json");
  assert.equal(path.basename(second), "20261217T091500Z-2.json");
  assert.deepEqual(fs.readdirSync(dir).sort(), ["20261217T091500Z-2.json", "20261217T091500Z.json"]);
});

test("the summary has the five slowest scenarios in order, and the three totals", () => {
  const scenario = (number: number, seconds: number, calls: Call[] = []) => {
    const log = new RunLog({ branch: "b", commit: "c", smoke: false }, () => 0);
    log.begin(number, `scenario ${number}`, []);
    log.end(calls);
    return { ...log.record().scenarios[0]!, seconds };
  };
  const record: RunRecord = {
    ...new RunLog({ branch: "b", commit: "c", smoke: false }).record(),
    scenarios: [
      scenario(2, 10, [call("philLapsley", "repository/publish", 3), call("philLapsley", "feed/show", 0.25)]),
      scenario(3, 31, [call("brianKantor", "connection/pull", 2.5)]),
      scenario(4, 5),
      scenario(5, 48.2, [call("brianKantor", "repository/publish", 1.04), call("brianKantor", "group/pull", 1)]),
      scenario(6, 31),
      scenario(7, 1),
      scenario(8, 7),
    ],
  };
  assert.deepEqual(summary(record), [
    "Slowest: 5. scenario 5 (48.2 s), 3. scenario 3 (31.0 s), 6. scenario 6 (31.0 s), 2. scenario 2 (10.0 s), 8. scenario 8 (7.0 s)",
    "Calls: repository/publish 4.0 s, connection/pull 2.5 s, the rest 1.3 s",
  ]);
});
