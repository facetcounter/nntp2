/** start.cmd and nntp2.cmd, in a checkout whose code only says how it was run. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { root } from "../src/config.ts";
import { shellWord } from "../src/shell.ts";
import { paste, tempDir } from "./helpers.ts";

const onWindows = { skip: process.platform !== "win32" && "a .cmd file runs only on Windows" };

const REPORT = `console.log(JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2), node: process.version }));
process.exit(Number(process.env.CODE ?? 0));
`;

/** Runs `file` of a checkout with a space in its path, from another directory. */
function run(file: string, args = "", before = "") {
  const checkout = path.join(fs.realpathSync.native(tempDir("start")), "Phil's own nntp2");
  for (const dir of ["app", "src"]) fs.mkdirSync(path.join(checkout, dir), { recursive: true });
  for (const name of ["start.cmd", "nntp2.cmd", "mise.toml"]) {
    fs.copyFileSync(path.join(root, name), path.join(checkout, name));
  }
  for (const name of ["app/server.ts", "src/cli.ts"]) fs.writeFileSync(path.join(checkout, name), REPORT);
  const elsewhere = fs.realpathSync.native(tempDir("elsewhere"));
  const word = (text: string) => shellWord(text, "powershell");
  const { status, stdout, stderr } = paste(
    `$env:MISE_TRUSTED_CONFIG_PATHS = ${word(checkout)}; ${before}\n& ${word(path.join(checkout, file))} ${args}\nexit $LASTEXITCODE`,
    elsewhere,
  );
  const line = stdout.split(/\r?\n/).find((l) => l.startsWith("{"));
  const ran = line === undefined ? undefined : (JSON.parse(line) as { cwd: string; args: string[]; node: string });
  return { checkout, elsewhere, status, ran, said: stdout + stderr };
}

const major = (version: string) => version.split(".")[0];

test("start.cmd starts the app in its own directory, from any other", onWindows, () => {
  const { checkout, status, ran, said } = run("start.cmd");
  assert.equal(status, 0, said);
  assert.equal(ran?.cwd, checkout, said);
  assert.equal(major(ran.node), major(process.version));
  assert.equal(run("start.cmd", "", "$env:CODE = 3").status, 3);
});

test("start.cmd waits for a key after a fault, and not after Ctrl-C", onWindows, () => {
  const after = ({ said }: { said: string }) => said.slice(said.indexOf("}") + 1).trim();
  assert.notEqual(after(run("start.cmd", "", "$env:CODE = 3")), "", "pause says something, in the user's language");
  const stopped = run("start.cmd", "", "$env:CODE = -1073741510");
  assert.equal(after(stopped), "", stopped.said);
  // Windows gives the code with a sign or without one.
  assert.equal((stopped.status ?? 0) | 0, -1073741510);
});

test("nntp2.cmd passes its arguments on, and looks for files where the user is", onWindows, () => {
  const { elsewhere, status, ran, said } = run("nntp2.cmd", "item post -m 'two words' --image a.png");
  assert.equal(status, 0, said);
  assert.deepEqual(ran?.args, ["item", "post", "-m", "two words", "--image", "a.png"], said);
  assert.equal(ran.cwd, elsewhere);
  assert.equal(major(ran.node), major(process.version));
  assert.equal(run("nntp2.cmd", "", "$env:CODE = 3").status, 3);
});

test("with no mise, each says to run the installer", onWindows, () => {
  for (const file of ["start.cmd", "nntp2.cmd"]) {
    const { status, ran, said } = run(file, "", '$env:Path = "$env:SystemRoot\\System32"');
    assert.equal(status, 1, said);
    assert.equal(ran, undefined);
    assert.match(said, /install\\install\.cmd/);
  }
});
