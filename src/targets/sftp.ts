/**
 * A target that is a folder on a web server, reached with the `sftp` program
 * of OpenSSH, which macOS, Linux and Windows have. It signs in with the user's
 * SSH key or key agent, and never with a password. Node only.
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ANY_FILE, INDEX } from "../indexfile.ts";
import type { Bytes } from "../keys.ts";
import { ID, VERSION } from "../ref.ts";
import { sftpPath, type SftpSettings, type Target } from "./target.ts";

/** What a file is called on the server until all of it is there. */
export const PART = ".nntp2-part";

/** The program, and what comes before the arguments this gives it. A test gives a stand-in. */
export type Program = readonly [string, ...string[]];

/** How long one run may take, in milliseconds. It can send 20 files of 5 MB. */
const LONGEST = 30 * 60_000;
/** How many puts or deletes go in one run. */
const AT_ONCE = 20;

/** Something that `sftp` or the server said no to, with what to do about it. */
export class SftpProblem extends Error {
  readonly fix: string;
  constructor(message: string, fix: string) {
    super(message);
    this.fix = fix;
  }
}

/**
 * The arguments, always these options and nothing from the user before `--`.
 * The settings were checked by `targetFrom`, and nothing in them is an option.
 */
export function sftpArguments({ host, port, user }: SftpSettings): string[] {
  return [
    "-b",
    "-",
    "-P",
    String(port),
    "-o",
    "BatchMode=yes",
    "-o",
    "StrictHostKeyChecking=yes",
    "-o",
    "ConnectTimeout=30",
    "--",
    `${user}@${host.includes(":") ? `[${host}]` : host}`,
  ];
}

/** One command of a run, and what to do in its place when it fails: nothing, or other commands. */
interface Step {
  readonly line: string;
  readonly instead?: (said: string) => readonly Step[] | undefined;
}

/** What a run printed, and how it ended. `ran` is how many commands it began. */
interface Run {
  readonly out: string;
  readonly said: string;
  readonly code: number | null;
  readonly ran: number;
}

/** Whether a file or a folder that was asked for is not there. */
const notThere = (said: string): boolean => /not found|No such file/i.test(said);

/** Each name that a tree of `publicKey` can have, as written there, with the one it has while it arrives. */
function inTree(file: string, publicKey: string): boolean {
  const [top, ...rest] = file.replace(new RegExp(`${PART.replace(".", "\\.")}$`), "").split("/");
  if (top !== publicKey) return false;
  if (rest.length === 1) return ["profile.txt", INDEX, "nntp2-test.txt"].includes(rest[0]!);
  if (rest.length !== 2) return false;
  const [folder, name] = rest as [string, string];
  if (folder === "files") return ANY_FILE.test(name);
  return ID.test(folder) && name.endsWith(".txt") && VERSION.test(name.slice(0, -4));
}

/** The folder on the server that `settings` name. */
export function sftpTarget(settings: SftpSettings, program: Program = ["sftp"]): Target {
  const { host, user, folder } = settings;
  /** The folders this has made, or found there. */
  const made = new Set<string>();

  /** The path of `file` on the server, in quotes. Throws for one that could be read as something else. */
  const at = (file: string): string => {
    const full = `${folder}/${file}`;
    if (file.startsWith("/") || file.split("/").includes("") || !sftpPath(file) || !sftpPath(full)) {
      throw new Error(`${JSON.stringify(file)} cannot be a path on ${host}`);
    }
    return `"${full}"`;
  };

  /** Runs `sftp` once, in `cwd`, with `steps`. */
  function run(steps: readonly Step[], cwd: string): Promise<Run> {
    return new Promise((resolve, reject) => {
      const child = spawn(program[0], [...program.slice(1), ...sftpArguments(settings)], {
        cwd,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
        timeout: LONGEST,
      });
      const out: Buffer[] = [];
      const said: Buffer[] = [];
      child.stdout.on("data", (b: Buffer) => out.push(b));
      child.stderr.on("data", (b: Buffer) => said.push(b));
      child.stdin.on("error", () => undefined);
      child.on("error", (e: NodeJS.ErrnoException) =>
        reject(
          e.code === "ENOENT"
            ? new SftpProblem(
                "there is no sftp program on this computer",
                'It comes with the OpenSSH client. On Windows, add "OpenSSH Client" under Settings, System, ' +
                  'Optional features. On Linux, install the package "openssh-client". Then try again.',
              )
            : e,
        ),
      );
      child.on("close", (code) => {
        const text = Buffer.concat(out).toString("utf8");
        // In batch mode `sftp` prints each command before it runs it.
        const ran = text.split("\n").filter((line) => line.startsWith("sftp> ")).length;
        resolve({ out: text, said: Buffer.concat(said).toString("utf8"), code, ran });
      });
      child.stdin.end(steps.map((step) => `${step.line}\n`).join(""));
    });
  }

  /** What `said` means when the run never got to its commands. */
  function signInProblem(said: string): SftpProblem {
    const at = `${user}@${host}`;
    const connect = `Connect once yourself with "ssh ${at}", check the key it shows with your host, and try again.`;
    if (/REMOTE HOST IDENTIFICATION HAS CHANGED|has changed and you have requested strict/.test(said)) {
      return new SftpProblem(
        `${host} has another key than the one this computer knows for it, so it may not be the server it was`,
        `Ask your host whether its key changed. Only if it did, take the old one out with "ssh-keygen -R ${host}". ${connect}`,
      );
    }
    if (/Host key verification failed|host key is known/i.test(said)) {
      return new SftpProblem(`this computer does not know the key of ${host} yet`, connect);
    }
    if (/Permission denied|Too many authentication failures/i.test(said)) {
      return new SftpProblem(
        `${host} accepted no SSH key of yours for ${user}`,
        `Put your public key in ~/.ssh/authorized_keys of ${user} on the server, as your host says, or add your key ` +
          `to the agent with "ssh-add". Check that "ssh ${at}" signs in without a password.`,
      );
    }
    return new SftpProblem(
      `could not reach ${host}: ${lastLine(said) || "sftp stopped"}`,
      "Check the host, the port and the user, and that this computer is online.",
    );
  }

  /**
   * Runs `steps` in a new folder of its own, and gives what they printed,
   * after `use` has read the files that they got there. When one fails, runs
   * what it says to do in its place and the rest, or throws.
   */
  async function perform<T>(
    what: string,
    steps: readonly Step[],
    use: (cwd: string, out: string) => Promise<T>,
    put: readonly Bytes[] = [],
  ): Promise<T> {
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "nntp2-sftp-"));
    try {
      await Promise.all(put.map((bytes, i) => fs.writeFile(path.join(cwd, String(i)), bytes)));
      let left = steps;
      let out = "";
      for (;;) {
        const done = await run(left, cwd);
        out += done.out;
        if (done.code === 0) return await use(cwd, out);
        const failed = left[done.ran - 1];
        if (failed === undefined) throw signInProblem(done.said);
        // `sftp` ends with 255 when the connection does, and with 1 when a command fails.
        if (done.code !== 1)
          throw new Error(`could not ${what}: the connection to ${host} ended: ${lastLine(done.said)}`);
        const instead = failed.instead?.(done.said);
        if (instead === undefined) throw new Error(`could not ${what}: ${lastLine(done.said) || "sftp stopped"}`);
        left = [...instead, ...left.slice(done.ran)];
      }
    } finally {
      await fs.rm(cwd, { recursive: true, force: true });
    }
  }

  /** The names in each folder of `dirs`, by their path from the folder of the target. One that is not there has none. */
  async function names(dirs: readonly string[]): Promise<string[]> {
    if (dirs.length === 0) return [];
    const steps = dirs.map((dir) => ({
      line: `ls -1 ${at(dir)}`,
      instead: (said: string) => (notThere(said) ? [] : undefined),
    }));
    return perform(`list what is in ${folder} on ${host}`, steps, (_, out) =>
      Promise.resolve(
        out
          .split("\n")
          .filter((line) => line !== "" && !line.startsWith("sftp> "))
          .map((line) => {
            if (!line.startsWith(`${folder}/`))
              throw new Error(`could not list ${folder} on ${host}: it printed ${line}`);
            return line.slice(folder.length + 1);
          }),
      ),
    );
  }

  /** Each folder from the top of the server to the one of `file`, but those made already. */
  const foldersOf = (file: string): string[] => {
    const parts = `${folder}/${file}`.split("/").slice(0, -1);
    return parts.map((_, i) => parts.slice(0, i + 1).join("/")).filter((dir) => dir !== "" && !made.has(dir));
  };

  /** Gathers what is asked in one tick, and does it in one run. */
  function together<T>(work: (all: readonly T[]) => Promise<void>): (one: T) => Promise<void> {
    const waiting: { one: T; done: () => void; failed: (e: unknown) => void }[] = [];
    const flush = () => {
      const all = waiting.splice(0, AT_ONCE);
      if (waiting.length > 0) setImmediate(flush);
      work(all.map((w) => w.one)).then(
        () => all.forEach((w) => w.done()),
        (e: unknown) => all.forEach((w) => w.failed(e)),
      );
    };
    return (one) =>
      new Promise<void>((done, failed) => {
        if (waiting.length === 0) setImmediate(flush);
        waiting.push({ one, done, failed });
      });
  }

  const putAll = together<{ file: string; bytes: Bytes }>(async (all) => {
    const dirs = [...new Set(all.flatMap(({ file }) => foldersOf(file)))];
    const steps: Step[] = [
      // One that is there is no error. One that could not be made stops the put after it.
      ...dirs.map((dir) => ({ line: `-mkdir "${dir}"` })),
      ...all.flatMap(({ file }, i): Step[] => {
        const to = at(file);
        const part = at(`${file}${PART}`);
        return [
          { line: `put "${i}" ${part}` },
          {
            line: `rename ${part} ${to}`,
            // A server without the rename of OpenSSH cannot rename onto a file that is there.
            instead: () => [{ line: `-rm ${to}` }, { line: `rename ${part} ${to}` }],
          },
        ];
      }),
    ];
    const what = all.length === 1 ? `put ${all[0]!.file} on ${host}` : `put ${all.length} files on ${host}`;
    await perform(
      what,
      steps,
      () => Promise.resolve(),
      all.map(({ bytes }) => bytes),
    );
    for (const dir of dirs) made.add(dir);
  });

  const deleteAll = together<string>(async (all) => {
    const parents = [...new Set(all.map((file) => file.split("/").slice(0, -1).join("/")).filter((dir) => dir !== ""))];
    const steps: Step[] = [
      ...all.map((file) => ({ line: `rm ${at(file)}`, instead: (said: string) => (notThere(said) ? [] : undefined) })),
      // Fails, as it should, when something else is in it.
      ...parents.map((dir) => ({ line: `-rmdir ${at(dir)}` })),
    ];
    await perform(`delete ${all.length === 1 ? all[0] : `${all.length} files`} on ${host}`, steps, () =>
      Promise.resolve(),
    );
    for (const dir of parents) made.delete(`${folder}/${dir}`);
  });

  return {
    async top() {
      const steps = [{ line: `ls -1 "${folder}"`, instead: (said: string) => (notThere(said) ? [] : undefined) }];
      return perform(`list ${folder} on ${host}`, steps, (_, out) =>
        Promise.resolve(
          out
            .split("\n")
            .filter((line) => line !== "" && !line.startsWith("sftp> "))
            .map((line) => line.slice(line.lastIndexOf("/") + 1)),
        ),
      );
    },
    async list(under) {
      // A tree has files at its top, and in `files/` and the folder of each item.
      const top = await names([under]);
      const folders = top.filter((name) => {
        const last = name.slice(under.length + 1);
        return name !== under && (last === "files" || ID.test(last));
      });
      return [...top.filter((name) => !folders.includes(name)), ...(await names(folders))];
    },
    async get(file) {
      const steps = [{ line: `get ${at(file)} "got"`, instead: (said: string) => (notThere(said) ? [] : undefined) }];
      return perform(`read ${file} on ${host}`, steps, async (cwd) => {
        try {
          return new Uint8Array(await fs.readFile(path.join(cwd, "got")));
        } catch {
          return undefined;
        }
      });
    },
    put: (file, bytes) => putAll({ file, bytes }),
    delete: (file) => deleteAll(file),
    atOnce: AT_ONCE,
    // What no tree has, such as a page of the site, is left where it is.
    keeps: (file) => !inTree(file, file.split("/")[0]!),
  };
}

/** The last line that is not empty. */
function lastLine(text: string): string {
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .at(-1) ?? ""
  );
}
