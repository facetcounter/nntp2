import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { root } from "../src/config.ts";

/** Runs files of tests with the reporter, and gives what it prints. */
async function report(t: TestContext, files: Readonly<Record<string, string>>) {
  // The temporary directory is a link on macOS, and Node names a file by both paths.
  const temporary = await fs.realpath(os.tmpdir());
  const dir = await fs.mkdtemp(path.join(temporary, "nntp2-reporter-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) await fs.writeFile(path.join(dir, name), text);
  // Node runs no tests inside a test while this is set.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(
    process.execPath,
    [
      `--test-reporter=${pathToFileURL(path.join(root, "test/reporter.ts")).href}`,
      "--test",
      ...Object.keys(files).map((name) => path.join(dir, name)),
    ],
    { encoding: "utf8", env },
  );
  return { status: run.status, output: run.stdout };
}

const start = 'import { test } from "node:test";\n';

test("a test that passes is a dot, and what it printed is left out", async (t) => {
  const { status, output } = await report(t, {
    "passes.test.mjs": `${start}test("passes", () => console.log("from passes"));`,
  });
  assert.equal(status, 0);
  assert.equal(output.trim(), ".");
});

test("a test that fails shows its error and what its file printed", async (t) => {
  const { status, output } = await report(t, {
    "passes.test.mjs": `${start}test("passes", () => console.log("from passes"));`,
    "fails.test.mjs": `${start}test("fails", () => {
      console.log("from fails");
      throw new Error("outer", { cause: new Error("inner") });
    });`,
  });
  assert.equal(status, 1);
  assert.match(output, /✖ fails/);
  assert.match(output, /Error: outer/);
  assert.match(output, /Error: inner/);
  assert.match(output, /from fails/);
  assert.doesNotMatch(output, /from passes/);
});

test("a file that cannot be loaded shows why", async (t) => {
  const { status, output } = await report(t, {
    "crashes.test.mjs": 'import "./missing.mjs";',
  });
  assert.equal(status, 1);
  assert.match(output, /ERR_MODULE_NOT_FOUND/);
  assert.match(output, /missing\.mjs/);
});
