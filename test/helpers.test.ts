import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import { importable, tempDir } from "./helpers.ts";

/** Runs a file with one test that does `body`, and gives how it ended and what is left in its temporary folder. */
function left(body: string) {
  const dir = tempDir("helpers");
  const temp = path.join(dir, "temp");
  const outside = path.join(dir, "outside");
  // As if another checkout were running its tests.
  fs.mkdirSync(path.join(temp, "nntp2-other-abc123"), { recursive: true });
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "kept.txt"), "kept");
  const file = path.join(dir, "one.test.mjs");
  fs.writeFileSync(
    file,
    `import fs from "node:fs";
    import path from "node:path";
    import { test } from "node:test";
    import { tempDir } from ${importable(path.join(root, "test/helpers.ts"))};
    const outside = ${JSON.stringify(outside)};
    test("one", () => { ${body} });`,
  );
  // Node takes the temporary directory from TMPDIR, and on Windows from TEMP and TMP.
  const env: NodeJS.ProcessEnv = { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp };
  // Node runs no tests inside a test while this is set.
  delete env["NODE_TEST_CONTEXT"];
  const { status, stdout } = spawnSync(process.execPath, ["--test", file], { encoding: "utf8", env });
  assert.equal(fs.readFileSync(path.join(outside, "kept.txt"), "utf8"), "kept");
  return { status, stdout, names: fs.readdirSync(temp).map((name) => name.replace(/-[^-]*$/, "")) };
}

const fill = 'fs.writeFileSync(path.join(tempDir("one"), "a.txt"), "a"); tempDir("two");';

test("a test file that passes deletes the folders it made, and no other", () => {
  const { status, stdout, names } = left(fill);
  assert.equal(status, 0, stdout);
  assert.deepEqual(names, ["nntp2-other"]);
});

test("a test file that fails deletes them too", () => {
  const { status, stdout, names } = left(`${fill} throw new Error("it fails");`);
  assert.equal(status, 1);
  assert.match(stdout, /it fails/);
  assert.deepEqual(names, ["nntp2-other"]);
});

test("a folder that a test renamed is deleted", () => {
  const { status, stdout, names } = left('const dir = tempDir("one"); fs.renameSync(dir, `${dir}-gone`);');
  assert.equal(status, 0, stdout);
  assert.deepEqual(names, ["nntp2-other"]);
});

test("what a link in a folder points at is not deleted", () => {
  const { status, stdout, names } = left('fs.symlinkSync(outside, path.join(tempDir("one"), "link"), "junction");');
  assert.equal(status, 0, stdout);
  assert.deepEqual(names, ["nntp2-other"]);
});

test("a folder that cannot be deleted fails no test, and the others are still deleted", () => {
  const { status, stdout, names } = left(`const stuck = tempDir("stuck");
    ${fill}
    const { rmSync } = fs;
    fs.rmSync = (dir, options) => {
      if (dir === stuck) throw new Error("EBUSY");
      rmSync(dir, options);
    };`);
  assert.equal(status, 0, stdout);
  assert.deepEqual(names.sort(), ["nntp2-other", "nntp2-stuck"]);
});
