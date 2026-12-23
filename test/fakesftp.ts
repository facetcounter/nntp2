/**
 * A stand-in for `sftp -b -`, run as `node fakesftp.ts <settings> <arguments of sftp>`.
 * It keeps the files of the server in a folder, says what OpenSSH says, and
 * notes each run in a log. The settings are a JSON file that a test writes:
 *
 * root     the folder that a path on the server starts from
 * log      the file that each run is noted in, as a line of JSON
 * refuse   "key", "unknown" or "changed": signs in to nothing, as when the key is refused or that of the host is not known
 * legacy   renames as a server without the rename of OpenSSH does, which fails onto a file that is there
 * failOn   a command that has this in it fails, once
 */
import fs from "node:fs";
import path from "node:path";

interface Settings {
  readonly root: string;
  readonly log: string;
  readonly refuse?: "key" | "unknown" | "changed";
  readonly legacy?: boolean;
  failOn?: string;
}

const [file, ...args] = process.argv.slice(2);
const settings = JSON.parse(fs.readFileSync(file!, "utf8")) as Settings;
const lines = fs
  .readFileSync(0, "utf8")
  .split("\n")
  .filter((line) => line !== "");
fs.appendFileSync(settings.log, `${JSON.stringify({ args, lines, cwd: process.cwd() })}\n`);

const REFUSALS = {
  key: "facetcounter-test@example.com: Permission denied (publickey).\nConnection closed",
  unknown:
    "No ED25519 host key is known for example.com and you have requested strict checking.\nHost key verification failed.\nConnection closed",
  changed:
    "@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\nHost key for example.com has changed and you have requested strict checking.\nHost key verification failed.\nConnection closed",
};
if (settings.refuse !== undefined) {
  process.stderr.write(`${REFUSALS[settings.refuse]}\n`);
  process.exit(255);
}

/** The place on disk of a path on the server. Never outside `root`. */
function on(remote: string): string {
  const full = path.resolve(settings.root, remote);
  if (full !== settings.root && !full.startsWith(`${settings.root}${path.sep}`))
    throw new Failed(`${remote}: Permission denied`);
  return full;
}

class Failed extends Error {}

const exists = (p: string) => fs.existsSync(p);

function run(command: string, [a, b]: string[]): string[] {
  switch (command) {
    case "put": {
      const from = path.resolve(a!);
      if (!exists(from)) throw new Failed(`stat local "${a}": No such file or directory`);
      if (!exists(path.dirname(on(b!)))) throw new Failed(`dest open "${b}": No such file or directory`);
      fs.copyFileSync(from, on(b!));
      return [];
    }
    case "get":
      if (!exists(on(a!)) || fs.statSync(on(a!)).isDirectory()) throw new Failed(`File "${a}" not found.`);
      fs.copyFileSync(on(a!), path.resolve(b!));
      return [];
    case "rename":
      if (!exists(on(a!))) throw new Failed(`remote rename "${a}" to "${b}": No such file or directory`);
      if (settings.legacy === true && exists(on(b!))) throw new Failed(`remote rename "${a}" to "${b}": Failure`);
      fs.renameSync(on(a!), on(b!));
      return [];
    case "rm":
      if (!exists(on(a!))) throw new Failed(`remote delete ${a}: No such file or directory`);
      fs.rmSync(on(a!));
      return [];
    case "mkdir":
      if (exists(on(a!)) || !exists(path.dirname(on(a!)))) throw new Failed(`remote mkdir "${a}": Failure`);
      fs.mkdirSync(on(a!));
      return [];
    case "rmdir":
      try {
        fs.rmdirSync(on(a!));
      } catch {
        throw new Failed(`remote rmdir "${a}": Failure`);
      }
      return [];
    case "ls": {
      const dir = b!;
      if (a !== "-1") throw new Failed(`ls ${a}: not in the stand-in`);
      if (!exists(on(dir))) throw new Failed(`Can't ls: "${dir}" not found`);
      if (!fs.statSync(on(dir)).isDirectory()) return [dir];
      return fs
        .readdirSync(on(dir))
        .filter((name) => !name.startsWith("."))
        .sort()
        .map((name) => `${dir}/${name}`);
    }
    default:
      throw new Failed(`Invalid command.`);
  }
}

for (const line of lines) {
  process.stdout.write(`sftp> ${line}\n`);
  const ignore = line.startsWith("-");
  const [command, ...rest] = [...line.slice(ignore ? 1 : 0).matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]!);
  try {
    if (settings.failOn !== undefined && line.includes(settings.failOn)) {
      delete settings.failOn;
      fs.writeFileSync(file!, JSON.stringify(settings));
      throw new Failed(`${line}: Failure`);
    }
    for (const out of run(command!, rest)) process.stdout.write(`${out}\n`);
  } catch (e) {
    if (!(e instanceof Failed)) throw e;
    process.stderr.write(`${e.message}\n`);
    if (!ignore) process.exit(1);
  }
}
