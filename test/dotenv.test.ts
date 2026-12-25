/** Changing `.env`: which bytes change, who can read the file, and what a failure leaves. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { parseEnv } from "node:util";
import { CannotChange, changeEnvFile, withValues } from "../src/dotenv.ts";
import { patience } from "../src/own/lock.ts";
import { needsLinks, tempDir } from "./helpers.ts";

const NAME = "NNTP2_S3_SECRET";
const set = (text: string, value = "new") => withValues(text, { [NAME]: value });

test("one line changes, and every other stays byte for byte", () => {
  const cases: [what: string, before: string, after: string][] = [
    ["an empty file", "", `${NAME}='new'\n`],
    ["a new line", "# mine\nA=1\n", `# mine\nA=1\n${NAME}='new'\n`],
    ["a changed one", `# mine\n${NAME}=old\n\n  B = "2" # two\n`, `# mine\n${NAME}='new'\n\n  B = "2" # two\n`],
    ["one with export", `export ${NAME}=old\nA=1\n`, `${NAME}='new'\nA=1\n`],
    ["an empty one, and a comment with the name", `#${NAME}=x\n${NAME}=\nA=1`, `#${NAME}=x\n${NAME}='new'\nA=1`],
    ["one that is there twice", `${NAME}=a\nA=1\n${NAME}=b\nB=2\n`, `${NAME}='new'\nA=1\nB=2\n`],
    ["no line break at the end", "A=1", `A=1\n${NAME}='new'\n`],
    ["the last line, with no line break", `A=1\n${NAME}=old`, `A=1\n${NAME}='new'`],
    ["Windows line endings", `A=1\r\n${NAME}=old\r\nB=2\r\n`, `A=1\r\n${NAME}='new'\r\nB=2\r\n`],
    ["a new line after Windows line endings", "A=1\r\nB=2", `A=1\r\nB=2\r\n${NAME}='new'\r\n`],
    ["another value over several lines", `A="1\n2=3"\n${NAME}=old\n`, `A="1\n2=3"\n${NAME}='new'\n`],
    ["a name that ends the same", `MY_${NAME}=a\n`, `MY_${NAME}=a\n${NAME}='new'\n`],
  ];
  for (const [what, before, after] of cases) assert.equal(set(before), after, what);
});

test("a value is read back as it was given, with # and = in it", () => {
  for (const value of ["a#b=c", "#", "a=b==", "\\n$HOME${A}", "codeberg.org=x git.example.org=y"]) {
    assert.equal(parseEnv(set("A=1\n", value))[NAME], value);
  }
});

test("a file that would be read another way afterwards is refused, without a value in what is said", () => {
  const several = [
    `${NAME}="old\nsecret-rest"\nA=1\n`,
    `A="1\n${NAME}=secret-rest\n2"\n`,
    `${NAME}="old\nmore=secret-rest"\n`,
  ];
  for (const text of several) {
    assert.throws(
      () => set(text),
      (e) => e instanceof CannotChange && e.message.includes(NAME) && !/secret-rest|new'/.test(e.message),
      text,
    );
  }
  assert.throws(() => set("", "it's"), CannotChange, "a value that cannot be quoted");
});

const mode = (file: string) => fs.statSync(file).mode & 0o777;

test("the file is its owner's alone, and the values are in the environment", async () => {
  const file = path.join(tempDir("env"), ".env");
  const env: NodeJS.ProcessEnv = {};
  await changeEnvFile(file, () => ({ [NAME]: "one" }), env);
  assert.deepEqual(env, { [NAME]: "one" });
  if (process.platform !== "win32") assert.equal(mode(file), 0o600);
  fs.chmodSync(file, 0o644);
  // What a program that was stopped left.
  fs.writeFileSync(`${file}.new`, "half", { mode: 0o644 });
  await changeEnvFile(file, (now) => ({ [NAME]: `${now[NAME]}-two` }), env);
  assert.equal(fs.readFileSync(file, "utf8"), `${NAME}='one-two'\n`);
  if (process.platform !== "win32") assert.equal(mode(file), 0o600);
  assert.equal(fs.existsSync(`${file}.new`), false);
});

test("a write that fails leaves the old file and the environment", async () => {
  const file = path.join(tempDir("env"), ".env");
  fs.writeFileSync(file, "A=1\n");
  fs.mkdirSync(`${file}.new`);
  const env: NodeJS.ProcessEnv = {};
  await assert.rejects(
    changeEnvFile(file, () => ({ [NAME]: "secret-value" }), env),
    (e: Error) => {
      return !e.message.includes("secret-value");
    },
  );
  assert.equal(fs.readFileSync(file, "utf8"), "A=1\n");
  assert.deepEqual(env, {});

  fs.rmdirSync(`${file}.new`);
  fs.writeFileSync(file, Buffer.from([0x41, 0x3d, 0xe9, 0x0a]));
  await assert.rejects(
    changeEnvFile(file, () => ({ [NAME]: "x" }), env),
    CannotChange,
    "bytes that are not UTF-8",
  );
  assert.deepEqual([...fs.readFileSync(file)], [0x41, 0x3d, 0xe9, 0x0a]);
});

test("a rename that fails leaves the old file, and no copy with the value", async (t) => {
  const file = path.join(tempDir("env"), ".env");
  fs.writeFileSync(file, "A=1\n");
  t.mock.method(fs.promises, "rename", () => Promise.reject(new Error("the disk is full")));
  await assert.rejects(
    changeEnvFile(file, () => ({ [NAME]: "x" }), {}),
    /the disk is full/,
  );
  assert.equal(fs.readFileSync(file, "utf8"), "A=1\n");
  assert.equal(fs.existsSync(`${file}.new`), false);
});

test("a symbolic link stays one, and the file it leads to is written", needsLinks, async () => {
  const [here, there] = [path.join(tempDir("env"), ".env"), path.join(tempDir("shared"), "secrets")];
  fs.symlinkSync(there, here);
  for (const value of ["made", "changed"]) {
    await changeEnvFile(here, () => ({ [NAME]: value }), {});
    assert.ok(fs.lstatSync(here).isSymbolicLink());
    assert.equal(fs.readFileSync(there, "utf8"), `${NAME}='${value}'\n`);
  }
});

test("two changes at once both stay", async () => {
  const file = path.join(tempDir("env"), ".env");
  const names = ["A", "B", "C", "D", "E"].map((n) => `NNTP2_${n}_SECRET`);
  await Promise.all(names.map((name) => changeEnvFile(file, () => ({ [name]: "x" }), {})));
  assert.deepEqual(Object.keys(parseEnv(fs.readFileSync(file, "utf8"))).sort(), names);
});

test("a change that waits too long changes nothing", async (t) => {
  const file = path.join(tempDir("env"), ".env");
  const { limit } = patience;
  t.after(() => (patience.limit = limit));
  patience.limit = 50;
  const other = new DatabaseSync(`${file}.lock`);
  other.exec("BEGIN EXCLUSIVE");
  await assert.rejects(
    changeEnvFile(file, () => ({ [NAME]: "x" }), {}),
    /still being saved/,
  );
  other.close();
  assert.equal(fs.existsSync(file), false);
});
