/**
 * Experiments: every user on a branch of their real content repository, in
 * checkouts of their own, so nothing touches `me/` or the default branch.
 *
 *     npm run experiment -- start <branch> [--empty] [me | <simulated user>]...
 *     npm run experiment -- reset <branch>
 *     npm run experiment -- list
 *
 * The checkouts are in `nntp2-experiments/<branch>/<user>/`, beside the main
 * checkout. Each uses the user's own key file where it is, and never a copy.
 * See "Experiments on a branch" in the README.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { branchName, config, experimentsDirIn, root, simulationDirIn } from "../src/config.ts";
import { currentBranch, deleteRemoteBranch, hasRemoteBranch, isRepository, pushUrl, remoteUrl } from "../src/git.ts";
import { exists, isMissing } from "../src/files.ts";
import { ownAddresses, publicAddress } from "../src/githubaddress.ts";
import { loadKeyFile } from "../src/own/keyfile.ts";
import { readOwnProfile, writeOwnProfile } from "../src/own/profile.ts";
import { publish } from "../src/own/publish.ts";
import { initRepository } from "../src/own/repository.ts";
import { now } from "../src/signed.ts";

const USAGE = `usage:
  npm run experiment -- start <branch> [--empty] [me | <simulated user>]...
                                                                    make a checkout on the branch for each user,
                                                                    with --empty holding only a profile with their handle
  npm run experiment -- reset <branch>                              delete the branch, unless it was there before, and the checkouts
  npm run experiment -- list                                        list the experiments on this machine`;

class UsageError extends Error {}

interface User {
  readonly name: string;
  readonly meDir: string;
  readonly keyFile: string;
}

/** The directory that holds the main checkout, also when run from a worktree. */
function beside(): string {
  const { status, stdout } = spawnSync("git", ["-C", root, "rev-parse", "--path-format=absolute", "--git-common-dir"], {
    encoding: "utf8",
  });
  if (status !== 0) throw new Error(`${root} is not a git checkout`);
  return path.resolve(stdout.trim(), "../..");
}

const parent = beside();
const simDir = simulationDirIn(parent);
const experimentsDir = experimentsDirIn(parent);

async function directories(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

/** You and each simulated user, with their real `me/`. */
async function allUsers(): Promise<User[]> {
  const users: User[] = [{ name: "me", meDir: config.meDir, keyFile: config.keyFile }];
  for (const name of await directories(simDir)) {
    const meDir = path.join(simDir, name, "me");
    if (name !== "me" && isDirectoryRepository(meDir))
      users.push({ name, meDir, keyFile: path.join(meDir, "identity.key") });
  }
  return users;
}

function isDirectoryRepository(dir: string): boolean {
  try {
    return isRepository(dir);
  } catch {
    return false;
  }
}

/** Named users, or everyone, with each identity once. */
async function chosen(names: readonly string[]): Promise<User[]> {
  const users = await allUsers();
  if (names.length > 0) {
    return names.map((name) => {
      const user = users.find((u) => u.name === name);
      if (user === undefined) throw new UsageError(`no user ${name}. There is ${users.map((u) => u.name).join(", ")}.`);
      return user;
    });
  }
  const seen = new Set<string>();
  const once: User[] = [];
  for (const user of users) {
    const { publicKey } = await loadKeyFile(user.keyFile);
    if (!seen.has(publicKey)) once.push(user);
    seen.add(publicKey);
  }
  return once;
}

/** What is in a JSON file, or undefined when it is not there. */
async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (e) {
    if (isMissing(e)) return undefined;
    throw e;
  }
}

/** Says whether the repository had the branch before the experiment, so that a reset knows to leave it. */
const recordIn = (dir: string) => path.join(dir, "experiment.json");

/**
 * Throws when the checkout in `dir` is not for `user`: someone else had that
 * name when the experiment started, and it would act with their key.
 */
async function checkIsFor(user: User, dir: string, location: string): Promise<void> {
  const origin = remoteUrl(path.join(dir, "me"));
  const settings = (await readJson(path.join(dir, "local.json"))) as { identity?: { keyFile?: string } } | undefined;
  const keyFile = settings?.identity?.keyFile;
  if (
    origin !== undefined &&
    (publicAddress(origin) ?? origin) === location &&
    (keyFile ?? user.keyFile) === user.keyFile
  )
    return;
  throw new Error(
    `${dir} is for another user: ${origin ?? "no origin"}, with the key ${keyFile ?? "of nobody"}. ` +
      "Use another branch name, or reset that experiment first.",
  );
}

/**
 * Leaves `user` only a profile with no bio and no connections, and publishes
 * that on the branch, so that everyone else in the experiment reads it too.
 * Their default branch stays as it is.
 */
async function empty(user: User, meDir: string, branch: string): Promise<void> {
  const identity = await loadKeyFile(user.keyFile);
  const current = await readOwnProfile(meDir, identity.publicKey);
  if (current === undefined) throw new Error("has no profile yet");
  const tree = path.join(meDir, identity.publicKey);
  for (const name of await fs.readdir(tree)) {
    if (name !== "profile.txt") await fs.rm(path.join(tree, name), { recursive: true });
  }
  await writeOwnProfile(meDir, identity, { ...current, bio: "", connections: [], updated: now() });
  const { pushed } = await publish(meDir, user.keyFile, branch);
  if (!pushed) throw new Error("could not publish the empty profile");
}

async function start(branch: string, names: readonly string[], startEmpty: boolean): Promise<void> {
  if (config.branch !== undefined)
    throw new Error("this checkout is already in an experiment. Run this from one that is not.");
  const failed: string[] = [];
  for (const user of await chosen(names)) {
    const dir = path.join(experimentsDir, branch, user.name);
    const meDir = path.join(dir, "me");
    let made: string | undefined;
    try {
      const url = remoteUrl(user.meDir);
      if (url === undefined) throw new Error(`${user.meDir} has no origin`);
      const addresses = ownAddresses(url, pushUrl(user.meDir));
      const settingsFile = path.join(dir, "local.json");
      if (isDirectoryRepository(meDir)) {
        await checkIsFor(user, dir, addresses.location);
        // The settings are written last. Without them, an earlier start was cut short, and this one finishes it.
        if (await exists(settingsFile)) {
          console.log(`${user.name}: already on ${branch}`);
          continue;
        }
      }
      made = await fs.mkdir(dir, { recursive: true });
      await fs.mkdir(path.join(dir, "connections"), { recursive: true });
      await initRepository(meDir, user.keyFile, addresses, branch);
      // A start that was cut short can have made the branch itself, and its record says so.
      const record = (await readJson(recordIn(dir))) as { branchWasThere: boolean } | undefined;
      const branchWasThere = record?.branchWasThere ?? hasRemoteBranch(meDir, branch);
      if (startEmpty && branchWasThere) {
        throw new Error(`${branch} is there already, and --empty would take out what is on it. Use another name.`);
      }
      await fs.writeFile(recordIn(dir), JSON.stringify({ branchWasThere }) + "\n");
      if (startEmpty) await empty(user, meDir, branch);
      // The settings a worktree or a command needs to act as this user here.
      const settings = {
        me: { dir: meDir },
        connections: { dir: path.join(dir, "connections") },
        ghosts: { dir: path.join(dir, "ghosts") },
        members: { dir: path.join(dir, "members") },
        hosting: { dir: path.join(dir, "hosting") },
        identity: { keyFile: user.keyFile },
        branch,
      };
      await fs.writeFile(settingsFile, JSON.stringify(settings, null, 2) + "\n");
      const kept = branchWasThere ? `, on the ${branch} that was there already. A reset will not delete it` : "";
      console.log(`${user.name}: ${meDir}${kept}`);
    } catch (e) {
      // Only what this made. A directory that was there can hold anything.
      if (made !== undefined) await fs.rm(dir, { recursive: true, force: true });
      failed.push(`${user.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if ((await directories(path.join(experimentsDir, branch))).length === 0) {
    await fs.rm(path.join(experimentsDir, branch), { recursive: true, force: true });
  }
  if (failed.length > 0) throw new Error(`could not start ${branch} for everyone:\n  ${failed.join("\n  ")}`);
}

async function reset(branch: string): Promise<void> {
  const dir = path.join(experimentsDir, branch);
  const names = await directories(dir);
  if (names.length === 0) throw new Error(`no experiment ${branch} in ${experimentsDir}`);
  // The branches first: if one cannot be reached, the checkouts stay, and running this again finishes it.
  for (const name of names) {
    const meDir = path.join(dir, name, "me");
    if (!isDirectoryRepository(meDir)) continue;
    const on = currentBranch(meDir);
    if (on !== branch) throw new Error(`${meDir} is on ${on ?? "no branch"}, not ${branch}. Not touching it.`);
    const record = (await readJson(recordIn(path.join(dir, name)))) as { branchWasThere?: boolean } | undefined;
    if (record?.branchWasThere === true) {
      console.log(`${name}: left ${branch} on ${remoteUrl(meDir)}, because it was there before the experiment`);
      continue;
    }
    const deleted = await deleteRemoteBranch(meDir, branch);
    console.log(`${name}: ${deleted ? `deleted ${branch} from ${remoteUrl(meDir)}` : "had published nothing on it"}`);
  }
  await fs.rm(dir, { recursive: true, force: true });
  console.log(`Deleted ${dir}. Copies that anyone fetched, or that the host keeps, may remain.`);
}

async function list(): Promise<void> {
  const branches = await directories(experimentsDir);
  if (branches.length === 0) console.log("No experiments.");
  for (const b of branches) console.log(`${b}: ${(await directories(path.join(experimentsDir, b))).join(", ")}`);
}

const [command, name, ...rest] = process.argv.slice(2);
try {
  const branch = branchName(name ?? "");
  if (branch === "main" || branch === "master") throw new UsageError(`${branch} is not for experiments`);
  if (command === "list" && name === undefined) await list();
  else if (branch === undefined) throw new UsageError("give a command and a branch");
  else if (command === "start") {
    await start(
      branch,
      rest.filter((arg) => arg !== "--empty"),
      rest.includes("--empty"),
    );
  } else if (command === "reset" && rest.length === 0) await reset(branch);
  else if (command === "dir" && rest.length === 0) console.log(path.join(experimentsDir, branch));
  else throw new UsageError(`unknown command ${command}`);
} catch (e) {
  console.error(`experiment: ${e instanceof Error ? e.message : String(e)}`);
  if (e instanceof UsageError) console.error(USAGE);
  process.exitCode = e instanceof UsageError ? 2 : 1;
}
