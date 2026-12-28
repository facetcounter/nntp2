/**
 * Tests what fetching one repository needs, or publishing to the user's own,
 * one thing at a time, and says what to do about each that is wrong. Changes
 * nothing.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { NewerProfile, profileAt, whereElse } from "./connections.ts";
import { shellHere } from "./files.ts";
import {
  currentBranch,
  gitVersion,
  hasCommit,
  headCommit,
  isAhead,
  isRepository,
  pushProblem,
  readProblem,
  refsAt,
  wasHere,
} from "./git.ts";
import { unreachable } from "./hosts/github.ts";
import { githubRepository, readingAddress, sameAddress, separateAddresses } from "./githubaddress.ts";
import { PULL_LOSES, pullCommands } from "./own/memory.ts";
import { isStatic } from "./staticaddress.ts";
import { hasTree } from "./staticcopy.ts";
import { type Connection, dirName, type Profile } from "./profile.ts";
import { addressWord, installCommand, inTurn, shellWord } from "./shell.ts";
import type { Check, Destination, Troubleshooting } from "./views.ts";

/**
 * Tests everything that fetching `location` needs. `connection` is the one it
 * belongs to, if the user has added it, and `connections` is all of them.
 * `dir` holds the copies. Reads no address but `location`.
 */
export async function troubleshoot(
  dir: string,
  location: string,
  {
    connection,
    connections = [],
    branch,
  }: { readonly connection?: Connection; readonly connections?: readonly Connection[]; readonly branch?: string } = {},
): Promise<Troubleshooting> {
  if (isStatic(location)) return troubleshootStatic(dir, location, connection, connections);
  const reading = readProblem(location);
  const [git, here, gitHub, problem] = await Promise.all([
    checkGit(),
    checkCopy(dir, connection),
    githubRepository(location) === undefined ? undefined : checkGitHub(reading),
    reading,
  ]);
  const moving =
    problem === undefined || connection === undefined ? [] : await ifTheyMoved(dir, connections, connection);
  const checks = [git, ...(gitHub === undefined ? [] : [gitHub]), checkReading(problem, moving)];
  // When it cannot be read, this would only fail again.
  if (problem === undefined) checks.push(...(await checkProfile(location, connection, branch)));
  return { location, checks: adviseOnce([...checks, here]) };
}

/** As `troubleshoot`, for a static host: all that is asked of one is files, so reading their profile tests it. */
async function troubleshootStatic(
  dir: string,
  location: string,
  connection: Connection | undefined,
  connections: readonly Connection[],
): Promise<Troubleshooting> {
  const name = "Their profile can be read there";
  const here = await checkCopy(dir, connection);
  let check: Check;
  try {
    const { handle, publicKey, location: now } = await profileAt(location, undefined, connection?.publicKey);
    return {
      location,
      checks: [
        { name, result: "ok", detail: `${handle ?? "No handle"}, ${publicKey}` },
        ...ifElsewhere(now, location, connection),
        here,
      ],
    };
  } catch (e) {
    const newer = e instanceof NewerProfile;
    const moving = newer || connection === undefined ? [] : await ifTheyMoved(dir, connections, connection);
    const fix = [(newer ? UPDATE : fixFor(message(e))) ?? [], moving].flat().join(" ");
    check = { name, result: "problem", detail: message(e), ...(fix === "" ? {} : { fix }) };
  }
  return { location, checks: adviseOnce([check, here]) };
}

/** `checks`, with what is not published yet after them, and the same advice once. */
export const withWaiting = (checks: readonly Check[], waiting: Waiting): Check[] =>
  adviseOnce([...checks, ...noteWaiting(waiting)]);

/** The same advice once, under the first test that calls for it. */
function adviseOnce(checks: readonly Check[]): Check[] {
  const given = new Set<string>();
  return checks.map(({ fix, ...check }): Check => {
    if (fix === undefined || given.has(fix)) return check;
    given.add(fix);
    return { ...check, fix };
  });
}

async function checkGit(): Promise<Check> {
  const name = "Git is installed";
  try {
    return { name, result: "ok", detail: await gitVersion() };
  } catch (e) {
    return {
      name,
      result: "problem",
      detail: message(e),
      fix: `Run ${installCommand(shellHere())}, then restart the app.`,
    };
  }
}

/** `reading` is what stops git reading the address. */
async function checkGitHub(reading: Promise<string | undefined>): Promise<Check> {
  const name = "GitHub can be reached";
  const [offline, problem] = await Promise.all([unreachable(), reading]);
  if (offline === undefined) return { name, result: "ok", detail: "GitHub answered this computer." };
  return {
    name,
    // Only its API did not answer, which a fetch does not need.
    result: problem === undefined ? "note" : "problem",
    detail: offline,
    fix: "Check that you are online, and open https://github.com in a browser. A VPN, a proxy or a firewall can block it. https://www.githubstatus.com says whether GitHub itself is down.",
  };
}

/** `moving` is what to do if they publish somewhere else now. */
function checkReading(problem: string | undefined, moving: readonly string[]): Check {
  const name = "The address can be read without a sign-in";
  if (problem === undefined) return { name, result: "ok", detail: "It can be read." };
  const fix = [fixFor(problem) ?? [], moving].flat().join(" ");
  return { name, result: "problem", detail: problem, ...(fix === "" ? {} : { fix }) };
}

/** The ways to someone's new address when the one in the user's line cannot be read. */
async function ifTheyMoved(dir: string, connections: readonly Connection[], connection: Connection): Promise<string[]> {
  const name = dirName(connection);
  const { moved, elsewhere } = await whereElse(dir, connections, connection);
  return [
    ...(moved === undefined ? [] : [`${name} says that they publish at ${moved} now. ${moveThere(name)}`]),
    ...elsewhere.map((e) => `${e.name} reads ${name} at ${e.location}. ${moveThere(name, e.location)}`),
    `If ${name} gives you a new address, run "nntp2 connection move ${name} <address>".`,
  ];
}

const moveThere = (name: string, location?: string) =>
  `To read them there, run: nntp2 connection move ${name}${location === undefined ? "" : ` ${addressWord(location, shellHere())}`}`;

/** What to do about what git said when the host could not be reached, whoever's repository it is. */
const NETWORK: readonly (readonly [RegExp, string])[] = [
  [
    /Could not resolve host|ENOTFOUND|EAI_AGAIN/i,
    "This computer cannot find the host. Check that you are online, and the spelling of the address.",
  ],
  [
    /timed out|timeout|Connection refused|Failed to connect|Couldn't connect|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH/i,
    "Something stops the connection, such as a firewall, a VPN or a proxy. Try another network.",
  ],
  [
    /certificate|SSL/i,
    "The connection is not trusted. Check the date and time of this computer, and whether a proxy or security software is in between.",
  ],
];

/** What to do about what git said, for the failures that people meet with a connection. */
const FIXES: readonly (readonly [RegExp, string])[] = [
  ...NETWORK,
  [
    /the host has no such file/i,
    "The address is wrong, or nothing is published there. Ask its owner for their connection line.",
  ],
  [/Host key verification failed/i, "This is an SSH address. Ask its owner for the one over HTTPS."],
  [
    /asks for a sign-in|error: 403|not found|does not exist|does not appear to be a git repository/i,
    "Open the address in a browser while signed out. If nothing is there, the address is wrong, or the repository was renamed or is private. Content repositories must be public: ask its owner.",
  ],
];

/** What to do about a profile in a newer format. Nothing is wrong with it, so its owner can do nothing. */
const UPDATE = 'Update nntp2: run "nntp2 app update", then restart the app.';

/** What to do when nothing says whose fault it is but the network's. */
const networkFix = (problem: string): string | undefined => NETWORK.find(([said]) => said.test(problem))?.[1];

function fixFor(problem: string): string | undefined {
  return FIXES.find(([said]) => said.test(problem))?.[1];
}

/** Whether their profile is there, with a note when it says that they publish somewhere else now. */
async function checkProfile(location: string, connection?: Connection, branch?: string): Promise<Check[]> {
  const name = "The repository has their profile";
  let profile: Profile;
  try {
    profile = await profileAt(location, branch);
  } catch (e) {
    const fix = e instanceof NewerProfile ? UPDATE : "Only its owner can put this right. Ask them to publish.";
    return [{ name, result: "problem", detail: message(e), fix }];
  }
  const { publicKey, handle, location: now } = profile;
  if (connection !== undefined && connection.publicKey !== publicKey) {
    return [
      {
        name,
        result: "problem",
        detail: `The profile there is for ${publicKey}, and your connection is to ${connection.publicKey}.`,
        fix: "Ask them, some other way than this repository, whether they have a new key. Do not trust it until they say so.",
      },
    ];
  }
  return [
    { name, result: "ok", detail: `${handle ?? "No handle"}, ${publicKey}` },
    ...ifElsewhere(now, location, connection),
  ];
}

/** A note when a profile at `location` says that its owner publishes at `now`, another address. */
function ifElsewhere(now: string | undefined, location: string, connection?: Connection): Check[] {
  if (now === undefined || sameAddress(now, location)) return [];
  return [
    {
      name: "They still publish at this address",
      result: "note",
      detail: `Their profile says that they publish somewhere else now: ${readingAddress(now)}`,
      ...(connection === undefined
        ? {}
        : {
            // The move goes by the copy here, which can be older than what was just read.
            fix: `To read them there, run "nntp2 connection pull" and then "nntp2 connection move ${dirName(connection)}".`,
          }),
    },
  ];
}

/** Whether a copy can be written here, and whether the one that is here can be fetched into. */
async function checkCopy(dir: string, connection?: Connection): Promise<Check> {
  const name = "The copy on this computer is sound";
  try {
    await checkWritable(dir);
  } catch (e) {
    return { name, result: "problem", detail: message(e), fix: `Make sure that you may write in ${dir}.` };
  }
  if (connection === undefined) return { name, result: "ok", detail: "There is none yet, and one can be made." };
  const copy = path.join(dir, dirName(connection));
  if (!(await fs.stat(copy).catch(() => undefined))) {
    return { name, result: "ok", detail: 'There is none yet. "Fetch" makes one.' };
  }
  if (!isRepository(copy)) {
    if (isStatic(connection.location) && (await hasTree(copy, connection.publicKey))) {
      return { name, result: "ok", detail: copy };
    }
    return { name, result: "note", detail: `${copy} is not a copy of what they publish.`, fix: '"Fetch" replaces it.' };
  }
  // Git makes these while it works, and one is left behind when it is stopped.
  for (const lock of ["index.lock", "shallow.lock", "HEAD.lock"]) {
    const file = path.join(copy, ".git", lock);
    if (await fs.stat(file).catch(() => undefined)) {
      return {
        name,
        result: "problem",
        detail: `Git was stopped while it worked, and left ${file}.`,
        fix: `If nothing is being fetched now, delete ${copy}. "Fetch" makes it again.`,
      };
    }
  }
  return { name, result: "ok", detail: copy };
}

/** Throws unless files can be made in `dir`, or in the nearest directory above it when it is not there. Makes nothing. */
async function checkWritable(dir: string): Promise<void> {
  const found = await fs.stat(dir).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT" && path.dirname(dir) !== dir) return undefined;
    throw e;
  });
  if (found === undefined) return checkWritable(path.dirname(dir));
  if (!found.isDirectory()) throw new Error(`${dir} is not a directory`);
  await fs.access(dir, fs.constants.W_OK);
}

/** What the user has written that is not on the host. */
export interface Waiting {
  /** Files that are saved and not committed. */
  readonly changes: number;
  /** Commits that were not pushed. */
  readonly unpushed: number;
}

/**
 * Tests the place that the content repository at `meDir` publishes to: whether
 * anyone can read it, whether this computer may write to it, and whether it has
 * something newer. Leaves nothing there. `origin` is its address, to show, and
 * `publicKey` is the user's, once they have one.
 */
export async function testDestination(
  meDir: string,
  origin: string,
  destination: Destination,
  waiting: Waiting,
  publicKey: string | undefined,
): Promise<Troubleshooting> {
  const [there, refused] = await Promise.all([refsThere(destination.readAt), pushProblem(meDir)]);
  const checks = [checkPublic(meDir, origin, there), checkPush(meDir, destination, refused)];
  // When it cannot be read, this would only fail again.
  if ("refs" in there) checks.push(checkNewer(meDir, there.refs, publicKey));
  return { location: destination.readAt ?? origin, checks: adviseOnce([...checks, ...noteWaiting(waiting)]) };
}

/** What a host has, or why it could not be read. The problem is undefined when there is no address to read. */
type There = { readonly refs: ReadonlyMap<string, string> } | { readonly problem: string | undefined };

async function refsThere(location: string | undefined): Promise<There> {
  if (location === undefined) return { problem: undefined };
  try {
    return { refs: await refsAt(location) };
  } catch (e) {
    return { problem: message(e) };
  }
}

function checkPublic(meDir: string, origin: string, there: There): Check {
  const name = "Anyone can read it";
  if ("refs" in there) return { name, result: "ok", detail: "It can be read without a sign-in." };
  if (there.problem === undefined) {
    return {
      name,
      result: "problem",
      detail: "Only you can read an SSH address, so nobody can read what you publish.",
      fix: `Give it the address that people read over HTTPS. Run:\n${separateAddresses(meDir, origin, shellHere())}`,
    };
  }
  return {
    name,
    result: "problem",
    detail: `Nobody can read what you publish. ${there.problem}`,
    fix:
      networkFix(there.problem) ??
      "Open the address in a browser while signed out. If nothing is there, the repository is private or the address is wrong. Make it public on its host.",
  };
}

function checkPush(meDir: string, destination: Destination, refused: string | undefined): Check {
  const name = "You can publish to it";
  if (refused === undefined) {
    return {
      name,
      result: "ok",
      detail: "The sign-in works and may write. Nothing was sent, so a rule of the host could still refuse a publish.",
    };
  }
  return { name, result: "problem", detail: refused, fix: pushFix(meDir, destination, refused) };
}

/** What to do when a push was refused, for the way that this computer signs in. */
function pushFix(meDir: string, { name, signIn, signInOf }: Destination, refused: string): string {
  if (signIn === "ssh" && /Host key verification failed/i.test(refused)) {
    return `This computer does not know ${name} yet. Connect to it once with ssh in a terminal, and check the key that it shows.`;
  }
  const network = networkFix(refused);
  if (network !== undefined) return network;
  const show = inTurn([`cd ${shellWord(meDir, shellHere())}`, "git remote get-url --push origin"], shellHere());
  const address = `Check that the address you push to is right and that your account may write there. To see it, run: ${show}`;
  const tokenHost = signInOf !== undefined && "host" in signInOf ? signInOf.host : name;
  switch (signIn) {
    case "token":
      return `${address}\nThe token in .env signs in. .env.example says what it must be allowed to do. To change it, press "Change the token" in the app, or run "nntp2 sign-in set ${tokenHost}".`;
    case "ssh":
      return `${address}\nAn SSH key signs in. Add the public one of this computer to your account at ${name}. If it has a passphrase, run "ssh-add" first.`;
    case "git":
      return name === "GitHub"
        ? `${address}\nThe sign-in that git has is used. Run "gh auth login", then "gh auth setup-git".`
        : `${address}\nThe sign-in that git has is used. Run "nntp2 sign-in set ${name}" to give a token for it, or sign in to it with git in a terminal and have git keep the sign-in.`;
    case "key":
    case "none":
      return address;
  }
}

/** Whether the host has a commit that did not come from here, by the rule that a publish goes by. */
function checkNewer(meDir: string, refs: ReadonlyMap<string, string>, publicKey: string | undefined): Check {
  const name = "Nothing there is newer";
  const branch = currentBranch(meDir);
  const there = branch === undefined ? undefined : refs.get(`refs/heads/${branch}`);
  if (there === undefined) return { name, result: "ok", detail: "Nothing is published there yet." };
  const head = headCommit(meDir);
  // A commit can be here and not in the branch, when it was only fetched.
  const known =
    hasCommit(meDir, there) && ((head !== undefined && isAhead(meDir, there, head)) || wasHere(meDir, there));
  if (known) return { name, result: "ok", detail: "All that is published there is on this computer." };
  const pull = publicKey === undefined ? ["git pull --rebase"] : pullCommands(meDir, publicKey);
  return {
    name,
    result: "problem",
    detail: "You published from another computer since, and a publish from this one would be refused.",
    fix: `Get what is there first. ${PULL_LOSES} Run: ${inTurn([`cd ${shellWord(meDir, shellHere())}`, ...pull], shellHere())}`,
  };
}

function noteWaiting({ changes, unpushed }: Waiting): Check[] {
  const of = (n: number, what: string) => (n === 0 ? [] : [`${n} ${what}${n === 1 ? "" : "s"}`]);
  const waits = [
    ...of(changes, "changed file"),
    ...(unpushed === 0 ? [] : [`${of(unpushed, "commit").join("")} not sent`]),
  ];
  if (waits.length === 0) return [];
  return [{ name: "Not everything is published", result: "note", detail: `${waits.join(", and ")}.` }];
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
