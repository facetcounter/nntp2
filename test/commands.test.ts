/** Commands for the user to copy, for each shell, and run in the one that this system has. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { base, cloneByHand, copyKey, parent, removeProfiles } from "../app/web/commands.ts";
import { shellHere } from "../src/files.ts";
import { separateAddresses } from "../src/githubaddress.ts";
import { addressWord, inTurn, inTurnLines, shellWord } from "../src/shell.ts";
import { emptyRepo, git, paste, tempDir } from "./helpers.ts";

const here = shellHere();

const printed = (commands: string) => paste(commands, tempDir("paste")).stdout;

test("any text is one word of a command, and the shell gives it back as it was", () => {
  assert.equal(shellWord("https://example.com/a.git", "sh"), "https://example.com/a.git");
  assert.equal(shellWord("C:\\Users\\RUNNER~1\\me", "powershell"), "C:\\Users\\RUNNER~1\\me");
  assert.equal(shellWord("C:\\Users\\Brian Kantor", "powershell"), "'C:\\Users\\Brian Kantor'");
  assert.equal(shellWord("Phil's \u2019own\u2019", "powershell"), "'Phil''s \u2019\u2019own\u2019\u2019'");
  const texts = ["https://example.com/$(id);x", "a'b`id`", "~/a", "a&b", "(a)", "@a", "a,b", "a\u2019; 'b", "C:\\a b"];
  for (const text of texts) {
    const word = shellWord(text, here);
    // As numbers, because the console of Windows has an encoding of its own.
    const said =
      here === "sh"
        ? printed(`printf %s ${word}`)
        : String.fromCharCode(
            ...printed(`function f($a) { ([int[]][char[]]$a) -join ',' }; f ${word}`).trim().split(",").map(Number),
          );
    assert.equal(said, text);
  }
});

test("an address that cmd would take apart is not put in a command for Windows", () => {
  for (const address of ["https://example.com/a&calc", 'https://example.com/a" b', "https://example.com/%PATH%"]) {
    assert.equal(addressWord(address, "powershell"), "'<the address>'");
    assert.equal(addressWord(address, "sh"), shellWord(address, "sh"));
  }
  assert.equal(addressWord("git@github.com:a/b.git", "powershell"), "git@github.com:a/b.git");
});

test("commands in turn stop at the first that fails", () => {
  const [good, bad] = ["echo one", "cd no-such-folder"];
  assert.match(printed(inTurn([good, "echo two"], here)), /one\s+two/);
  assert.doesNotMatch(printed(inTurn([bad, good, "echo two"], here)), /one|two/);
  assert.equal(inTurn(["a", "b", "c"], "sh"), "a && b && c");
  assert.equal(inTurn(["a", "b", "c"], "powershell"), "a; if ($?) { b; if ($?) { c } }");
});

test("the directory and the last name of a path, for each system", () => {
  const both = (p: string, shell: "sh" | "powershell") => [parent(p, shell), base(p, shell)];
  assert.deepEqual(both("/home/facet/me", "sh"), ["/home/facet", "me"]);
  assert.deepEqual(both("/me", "sh"), ["/", "me"]);
  assert.deepEqual(both("/home/a\\b", "sh"), ["/home", "a\\b"]);
  assert.deepEqual(both("C:\\Users\\phil\\me", "powershell"), ["C:\\Users\\phil", "me"]);
  assert.deepEqual(both("C:/Users/me", "powershell"), ["C:/Users", "me"]);
  assert.deepEqual(both("C:\\me", "powershell"), ["C:\\", "me"]);
});

test("each command quotes a path with a space and a quote in it", () => {
  const [sh, windows] = ["/home/Phil's own/me", "C:\\Phil's own\\me"];
  assert.equal(cloneByHand(sh, "sh"), "cd '/home/Phil'\\''s own' &&\ngit clone <git URL> me");
  assert.equal(cloneByHand(windows, "powershell"), "cd 'C:\\Phil''s own'; if ($?) { git clone <git URL> me }");
  assert.equal(
    copyKey("/home/Phil's own/my key", "sh"),
    "cd '/home/Phil'\\''s own' &&\ncp <your backup> 'my key' &&\nchmod 600 'my key'",
  );
  assert.match(
    copyKey("C:\\Phil's own\\my key", "powershell"),
    /^cd 'C:\\Phil''s own'; if \(\$\?\) { cp <your backup> 'my key'; if \(\$\?\) { icacls 'my key' \/reset; if \(\$\?\) { icacls 'my key' \/inheritance:r /,
  );
  for (const [dir, shell, cd] of [
    [sh, "sh", "cd '/home/Phil'\\''s own/me'"],
    [windows, "powershell", "cd 'C:\\Phil''s own\\me'"],
  ] as const) {
    const author = { name: "philLapsley", publicKey: "ab" };
    assert.equal(
      removeProfiles(dir, ["cd", "ef"], author, shell),
      inTurnLines(
        [
          cd,
          "git rm -r cd ef",
          'git -c user.name=philLapsley -c user.email=ab@nntp2.invalid commit -m "Remove other profiles"',
          "git push",
        ],
        shell,
      ),
    );
    assert.equal(
      separateAddresses(dir, "git@example.com:a.git", shell),
      inTurnLines(
        [cd, "git remote set-url --push origin git@example.com:a.git", "git remote set-url origin <the HTTPS address>"],
        shell,
      ),
    );
  }
  assert.equal(inTurnLines(["a", "b"], "sh"), "a &&\nb");
  assert.equal(inTurnLines(["a", "b"], "powershell"), "a; if ($?) { b }");
});

test("when the directory is not there, the commands change nothing where the terminal is", () => {
  const terminal = emptyRepo();
  const add = (file: string) => {
    fs.writeFileSync(path.join(terminal, file), "text");
    git(terminal, "add", file);
  };
  add("backup");
  git(terminal, "commit", "-q", "-m", "first");
  add("staged");
  const from = "https://example.com/other.git";
  git(terminal, "remote", "add", "origin", from);
  const head = git(terminal, "rev-parse", "HEAD");
  const gone = path.join(tempDir("gone"), "Phil's own");

  paste(removeProfiles(gone, ["cd"], { name: "philLapsley", publicKey: "ab" }, here), terminal);
  assert.equal(git(terminal, "rev-parse", "HEAD"), head, "what was staged is not committed");
  paste(copyKey(path.join(gone, "identity.key"), here).replace("<your backup>", "backup"), terminal);
  assert.ok(!fs.existsSync(path.join(terminal, "identity.key")), "the key is not copied");
  const source = here === "sh" ? "." : ".\\";
  paste(cloneByHand(path.join(gone, "me"), here).replace("<git URL>", source), terminal);
  assert.ok(!fs.existsSync(path.join(terminal, "me")), "nothing is cloned");
  const separate = separateAddresses(gone, "git@example.com:a.git", here);
  paste(separate.replace("<the HTTPS address>", "https://example.com/a.git"), terminal);
  assert.equal(git(terminal, "remote", "get-url", "origin").trim(), from);
  assert.equal(git(terminal, "remote", "get-url", "--push", "origin").trim(), from);
});

test("the commands for a key file put it in place, for its owner alone", () => {
  const dir = path.join(tempDir("key"), "Phil's own");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "backup"), "a key");
  const keyFile = path.join(dir, "identity.key");
  printed(copyKey(keyFile, here).replace("<your backup>", "backup"));
  assert.equal(fs.readFileSync(keyFile, "utf8"), "a key");
  if (here === "sh") assert.equal(fs.statSync(keyFile).mode & 0o777, 0o600);
  else {
    const { stdout } = spawnSync("icacls.exe", [keyFile], { encoding: "utf8" });
    assert.deepEqual(stdout.match(/:(\([A-Z]+\))+/g), [":(F)"], stdout);
  }
});
