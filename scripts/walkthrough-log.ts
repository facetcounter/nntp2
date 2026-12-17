/**
 * The log of a walkthrough run: its scenarios, how long each took, its checks,
 * and the calls the pages made to the app. `scripts/walkthrough.ts` fills it
 * in. Nothing here starts Chrome or uses the network, so that it can be tested.
 */
import fs from "node:fs";
import path from "node:path";

/** A scenario as its heading in docs/walkthrough.md has it. */
export interface Heading {
  readonly number: number;
  readonly title: string;
  /** The section says "Only by hand": the script does not run it. */
  readonly byHand: boolean;
}

/** The numbered headings of docs/walkthrough.md, such as `## 4. facetcounter-test finds the conversation`. */
export function headings(markdown: string): Heading[] {
  const found: Heading[] = [];
  for (const section of markdown.split(/^(?=## )/m)) {
    const m = /^## (\d+)\. (.+)$/m.exec(section);
    if (m?.index !== 0) continue;
    found.push({ number: Number(m[1]), title: m[2]!.trim(), byHand: section.includes("Only by hand") });
  }
  return found;
}

/** A call of `scenario()` in the script. */
export interface Named {
  readonly number: number;
  readonly title: string;
}

/** Each `scenario(4, "…")` in the source of the script, in order. */
export function scenariosIn(source: string): Named[] {
  return [...source.matchAll(/\bscenario\(\s*(\d+),\s*("(?:[^"\\]|\\.)*")\s*\)/g)].map((m) => ({
    number: Number(m[1]),
    title: JSON.parse(m[2]!) as string,
  }));
}

/** What `scenario(number, title)` gets wrong about the headings, or undefined when nothing. */
export function wrongName(all: readonly Heading[], { number, title }: Named): string | undefined {
  const heading = all.find((h) => h.number === number);
  if (heading === undefined) return `scenario ${number} "${title}" is not a heading in docs/walkthrough.md`;
  if (heading.title !== title) return `scenario ${number} is "${heading.title}" in docs/walkthrough.md, not "${title}"`;
  return undefined;
}

/**
 * What is wrong between the scenarios the script names and the headings: one
 * that is not a heading or has another title, one named twice, and a heading
 * that the script runs no `scenario()` for, unless it is done only by hand.
 */
export function mismatches(all: readonly Heading[], named: readonly Named[]): string[] {
  const wrong = named.map((n) => wrongName(all, n)).filter((w) => w !== undefined);
  for (const [i, n] of named.entries()) {
    if (named.findIndex((o) => o.number === n.number) < i) wrong.push(`scenario ${n.number} is named twice`);
  }
  for (const h of all) {
    if (!h.byHand && !named.some((n) => n.number === h.number)) {
      wrong.push(`${h.number}. ${h.title} has no scenario(${h.number}, …) in scripts/walkthrough.ts`);
    }
  }
  return wrong;
}

/** A call a page made to the app. */
export interface Call {
  /** Whose page made it. */
  readonly who: string;
  /** Such as `repository/publish`. */
  readonly route: string;
  readonly seconds: number;
}

/** The calls to one route, added up. */
export interface Route {
  readonly route: string;
  readonly calls: number;
  readonly seconds: number;
}

export interface ScenarioRecord {
  readonly number: number;
  readonly title: string;
  readonly seconds: number;
  readonly passed: number;
  /** The text of each check that failed. */
  readonly failed: readonly string[];
  /** Added up by route, slowest first. */
  readonly routes: readonly Route[];
  readonly calls: readonly Call[];
}

export interface RunRecord {
  /** RFC 3339, in UTC. */
  readonly started: string;
  /** Of the checkout the script ran from. */
  readonly branch: string;
  readonly commit: string;
  readonly smoke: boolean;
  /** "running" until it ends. */
  readonly result: "running" | "passed" | "failed" | "stopped";
  readonly seconds: number;
  /** Before the first scenario: starting the app and Chrome. */
  readonly before: number;
  /** After the last: the screenshots, stopping and the reset of the branch. */
  readonly after: number | null;
  /** The checks that are in no scenario, such as the errors in the pages at the end. */
  readonly passed: number;
  readonly failed: readonly string[];
  readonly scenarios: readonly ScenarioRecord[];
}

const tenth = (s: number) => Math.round(s * 10) / 10;
const milli = (s: number) => Math.round(s * 1000) / 1000;

/** Calls added up by route, slowest first. */
export function byRoute(calls: readonly Call[]): Route[] {
  const sums = new Map<string, { calls: number; seconds: number }>();
  for (const c of calls) {
    const sum = sums.get(c.route) ?? { calls: 0, seconds: 0 };
    sum.calls++;
    sum.seconds += c.seconds;
    sums.set(c.route, sum);
  }
  return [...sums]
    .map(([route, s]) => ({ route, calls: s.calls, seconds: milli(s.seconds) }))
    .sort((a, b) => b.seconds - a.seconds || a.route.localeCompare(b.route));
}

interface Open {
  readonly number: number;
  readonly title: string;
  readonly start: number;
  passed: number;
  readonly failed: string[];
}

/** A run as it goes. `now` is in milliseconds. */
export class RunLog {
  private readonly info: Pick<RunRecord, "branch" | "commit" | "smoke">;
  private readonly started: number;
  private readonly now: () => number;
  private readonly done: ScenarioRecord[] = [];
  private open: Open | undefined;
  private firstStart: number | undefined;
  private lastEnd: number | undefined;
  private ended: number | undefined;
  private result: RunRecord["result"] = "running";
  /** The checks in no scenario. */
  private readonly own: { passed: number; readonly failed: string[] } = { passed: 0, failed: [] };

  constructor(info: Pick<RunRecord, "branch" | "commit" | "smoke">, now: () => number = Date.now) {
    this.info = info;
    this.now = now;
    this.started = now();
  }

  /** Ends the scenario that runs, with the calls made in it, and starts the next. */
  begin(number: number, title: string, calls: readonly Call[]): void {
    this.end(calls);
    const start = this.now();
    this.firstStart ??= start;
    this.open = { number, title, start, passed: 0, failed: [] };
  }

  /** Ends the scenario that runs, if one does. */
  end(calls: readonly Call[]): void {
    const open = this.open;
    if (open === undefined) return;
    this.open = undefined;
    this.lastEnd = this.now();
    this.done.push({
      number: open.number,
      title: open.title,
      seconds: tenth((this.lastEnd - open.start) / 1000),
      passed: open.passed,
      failed: open.failed,
      routes: byRoute(calls),
      calls: calls.map((c) => ({ ...c, seconds: milli(c.seconds) })),
    });
  }

  /** Counts a check, in the scenario that runs, or in the run when none does. */
  check(what: string, passed: boolean): void {
    const into = this.open ?? this.own;
    if (passed) into.passed++;
    else into.failed.push(what);
  }

  /** Ends the run. A scenario that still runs ends too, with no calls. */
  finish(result: Exclude<RunRecord["result"], "running">): void {
    this.end([]);
    this.ended = this.now();
    this.result = result;
  }

  record(): RunRecord {
    const now = this.ended ?? this.now();
    const scenarios = [...this.done];
    if (this.open !== undefined) {
      const { start, ...open } = this.open;
      scenarios.push({
        ...open,
        failed: [...open.failed],
        seconds: tenth((now - start) / 1000),
        routes: [],
        calls: [],
      });
    }
    return {
      started: new Date(this.started).toISOString().replace(/\.\d+Z$/, "Z"),
      ...this.info,
      result: this.result,
      seconds: tenth((now - this.started) / 1000),
      before: tenth(((this.firstStart ?? now) - this.started) / 1000),
      after: this.ended === undefined || this.lastEnd === undefined ? null : tenth((this.ended - this.lastEnd) / 1000),
      passed: this.own.passed,
      failed: [...this.own.failed],
      scenarios,
    };
  }
}

/** The name of a run's file, from when it started, such as `20261217T091500Z`. */
export function stamp(started: Date): string {
  return started
    .toISOString()
    .replace(/\.\d+Z$/, "Z")
    .replace(/[-:]/g, "");
}

/** Makes the file for a run that started at `started`, in `dir`, without writing over another run's. */
export function newLogFile(dir: string, started: Date): string {
  fs.mkdirSync(dir, { recursive: true });
  for (let n = 1; ; n++) {
    const file = path.join(dir, `${stamp(started)}${n === 1 ? "" : `-${n}`}.json`);
    try {
      fs.closeSync(fs.openSync(file, "wx"));
      return file;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
}

/** Writes the record whole, so that a run that is killed leaves the last whole one. */
export function writeLog(file: string, record: RunRecord): void {
  const temp = `${file}.part`;
  fs.writeFileSync(temp, JSON.stringify(record, null, 2) + "\n");
  fs.renameSync(temp, file);
}

export const PUBLISH = "repository/publish";
export const FETCH = "connection/pull";

/** The lines printed at the end: the five slowest scenarios, and the time in calls to publish, to fetch and to the rest. */
export function summary(record: RunRecord): string[] {
  const slowest = [...record.scenarios]
    .sort((a, b) => b.seconds - a.seconds || a.number - b.number)
    .slice(0, 5)
    .map((s) => `${s.number}. ${s.title} (${s.seconds.toFixed(1)} s)`);
  const total = (keep: (route: string) => boolean) =>
    record.scenarios
      .flatMap((s) => s.routes)
      .filter((r) => keep(r.route))
      .reduce((sum, r) => sum + r.seconds, 0)
      .toFixed(1);
  return [
    `Slowest: ${slowest.join(", ")}`,
    `Calls: ${PUBLISH} ${total((r) => r === PUBLISH)} s, ${FETCH} ${total((r) => r === FETCH)} s, the rest ${total((r) => r !== PUBLISH && r !== FETCH)} s`,
  ];
}
