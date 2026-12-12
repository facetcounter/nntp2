#!/usr/bin/env node
/** The nntp2 command. */
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { config } from "./config.ts";
import {
  connect as addConnection,
  type Connections,
  disconnect as removeConnection,
  DISCONNECTED,
  dirName,
  refreshConnections,
  verifyConnections,
} from "./connections.ts";
import type { Profile } from "./profile.ts";
import { isEmoji } from "./item.ts";
import { formatRef, ID, parseRef, type Ref, VERSION } from "./ref.ts";
import { readTree } from "./tree.ts";
import {
  createKeyFile,
  edited,
  editOwnItem,
  initRepository,
  loadKeyFile,
  publish as publishRepository,
  publishState,
  react as addReaction,
  readOwnProfile,
  REMOVED,
  removeOwnItem,
  removeOwnVersion,
  unreact,
  updateOwnProfile,
  writeOwnItem,
} from "./store.ts";

const USAGE = `usage:
  nntp2 init <git-url>                          clone your content repository into me/
  nntp2 keygen                                  create an identity
  nntp2 profile [--handle <h>] [--bio <text>]   show your profile, or change and sign it
  nntp2 connect <location> [--alias <a>] [--key <public key>]
                                                add a pull connection and copy their repository
  nntp2 disconnect <name>                       remove a connection and its copy
  nntp2 pull                                    fetch every connection, resetting each copy to theirs
  nntp2 post [--title <t>] [-m <text>]          sign a new post; the text is read from stdin without -m
  nntp2 reply <ref> [-m <text>]                 sign a reply to <public key>/<contentid>[/<version>]
  nntp2 react [--remove] <ref> <emoji>          add a reaction, or remove yours
  nntp2 edit <content> [--title <t>] [-m <text>]
                                                sign the next version of your own content
  nntp2 remove <content>[/<version>]            delete your own content, or one version of it
  nntp2 verify                                  check every file in your tree and your connections' copies
  nntp2 publish [--yes]                         verify, commit and push your content repository`;

/** Shown before every publish. See "Published is permanent" in the content skill. */
const WARNING = `Publishing is permanent. Anyone can copy what you publish, and you
cannot take those copies back. Removing something later only changes
what your own repository serves from then on.`;

/** A mistake in how the command was called. Exits with 2 and prints the usage. */
class UsageError extends Error {}

async function init(args: string[]): Promise<void> {
  const { positionals } = parseArgs({ args, options: {}, allowPositionals: true });
  const [url] = positionals;
  if (url === undefined || positionals.length !== 1) throw new UsageError("give exactly one git URL");
  const status = await initRepository(config.meDir, config.keyFile, url);
  console.log(`${config.meDir} is a clone of ${url}, and git ignores ${config.keyFile} there.`);
  console.log(`Nothing is published until you run "nntp2 publish".`);
  if (status.stage === "no-key") console.log(`Next, run "nntp2 keygen" to create your identity.`);
  else if (status.stage === "no-profile") console.log(`Next, run "nntp2 profile --handle <h>" to make your profile.`);
}

async function keygen(args: string[]): Promise<void> {
  parseArgs({ args, options: {}, allowPositionals: false });
  const identity = await createKeyFile(config.meDir, config.keyFile);
  console.log(`Created ${config.keyFile}. Keep it safe: it is your identity, and nothing can recover it.`);
  console.log(`Your public key: ${identity.publicKey}`);
}

async function profile(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: { handle: { type: "string" }, bio: { type: "string" } },
    allowPositionals: false,
  });
  const identity = await loadKeyFile(config.keyFile);
  const current = await readOwnProfile(config.meDir, identity.publicKey);

  if (values.handle === undefined && values.bio === undefined) {
    if (current === undefined) {
      console.log(`public key: ${identity.publicKey}\nNo profile yet. Make one with "nntp2 profile --handle <h>".`);
    } else {
      show(current);
    }
    return;
  }

  const file = await updateOwnProfile(config.meDir, identity, {
    ...(values.handle === undefined ? {} : { handle: values.handle }),
    ...(values.bio === undefined ? {} : { bio: values.bio }),
  });
  console.log(`Wrote ${file}. Run "nntp2 publish" to publish it.`);
}

async function connect(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    options: { alias: { type: "string" }, key: { type: "string" } },
    allowPositionals: true,
  });
  const [location] = positionals;
  if (location === undefined || positionals.length !== 1) throw new UsageError("give exactly one location");
  const identity = await loadKeyFile(config.keyFile);
  const view = await addConnection(config.meDir, identity, config.connectionsDir, {
    location,
    ...(values.alias === undefined ? {} : { alias: values.alias }),
    ...(values.key === undefined ? {} : { key: values.key }),
  });
  const c = view.connection;
  console.log(`Connected to ${c.alias ?? c.handle ?? c.publicKey.slice(0, 16)}.`);
  console.log(`public key: ${c.publicKey}`);
  console.log(`handle:     ${c.handle ?? "(none)"}`);
  console.log(`copy:       ${config.connectionsDir}/${view.dir}`);
  console.log(`\n${CONNECT_NOTES}`);
}

async function post(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: { title: { type: "string" }, message: { type: "string", short: "m" } },
    allowPositionals: false,
  });
  const title = values.title?.trim() || undefined;
  if (title !== undefined && /[\r\n]/.test(title)) throw new UsageError("a title is one line");
  const text = await bodyText(values.message, "post");
  const identity = await loadKeyFile(config.keyFile);
  const key = await writeOwnItem(config.meDir, identity, {
    ...(title === undefined ? {} : { title }),
    body: new TextEncoder().encode(text),
  });
  console.log(formatRef(key));
  console.log(`Signed and saved. Nothing is published until you run "nntp2 publish".`);
}

async function reply(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    options: { message: { type: "string", short: "m" } },
    allowPositionals: true,
  });
  if (positionals.length !== 1) throw new UsageError("give exactly one reference");
  const ref = reference(positionals[0]!);
  const text = await bodyText(values.message, "reply");
  const identity = await loadKeyFile(config.keyFile);
  const key = await writeOwnItem(config.meDir, identity, { refs: [ref], body: new TextEncoder().encode(text) });
  console.log(formatRef(key));
  console.log(`Signed and saved. Nothing is published until you run "nntp2 publish".`);
}

async function react(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    options: { remove: { type: "boolean" } },
    allowPositionals: true,
  });
  if (positionals.length !== 2) throw new UsageError("give a reference and one emoji");
  const ref = reference(positionals[0]!);
  const emoji = positionals[1]!;
  if (!isEmoji(emoji)) throw new UsageError(`${JSON.stringify(emoji)} is not one emoji`);
  const identity = await loadKeyFile(config.keyFile);
  if (values.remove === true) {
    const removed = await unreact(config.meDir, identity, ref, emoji);
    if (removed === 0) {
      console.log(`You have no ${emoji} on that. Nothing was removed.`);
      return;
    }
    console.log(REMOVED);
    console.log(`Run "nntp2 publish" to publish the change.`);
    return;
  }
  const key = await addReaction(config.meDir, identity, ref, emoji);
  if (key === undefined) {
    console.log(`You already have ${emoji} on that. Nothing was written.`);
    return;
  }
  console.log(formatRef(key));
  console.log(`Signed and saved. Nothing is published until you run "nntp2 publish".`);
}

async function disconnect(args: string[]): Promise<void> {
  const { positionals } = parseArgs({ args, options: {}, allowPositionals: true });
  if (positionals.length !== 1) throw new UsageError("give exactly one connection: its name or public key");
  const identity = await loadKeyFile(config.keyFile);
  const done = await removeConnection(config.meDir, identity, config.connectionsDir, positionals[0]!);
  const name = dirName(done.connection);
  if (done.copyRemoved) console.log(`Removed ${name} from your profile and deleted its copy.`);
  else if (done.copyProblem !== undefined) {
    console.log(`Removed ${name} from your profile. Its copy could not be deleted, and now shows as a stray: ${done.copyProblem}`);
  } else console.log(`Removed ${name} from your profile.`);
  console.log(DISCONNECTED);
  console.log(`Nothing is published until you run "nntp2 publish".`);
}

async function pull(args: string[]): Promise<void> {
  parseArgs({ args, options: {}, allowPositionals: false });
  const profile = await ownProfile();
  const listed = await refreshConnections(config.connectionsDir, profile.connections);
  if (profile.connections.length === 0) {
    console.log(`You have no connections. Add one with "nntp2 connect <location>".`);
  }
  showConnections(listed, (v) => (v.fetchedAt === undefined ? "not fetched" : `fetched ${v.fetchedAt}`));
}

async function verify(args: string[]): Promise<void> {
  parseArgs({ args, options: {}, allowPositionals: false });
  const profile = await ownProfile();
  let failed = false;

  const own = await publishState(config.meDir, config.keyFile);
  const tree = await readTree(config.meDir, profile.publicKey);
  console.log(`you: ${tree.items.length} item${tree.items.length === 1 ? "" : "s"} verify`);
  for (const p of own.problems) console.log(`  ${p}`);
  if (own.problems.length > 0) failed = true;

  const checked = await verifyConnections(config.connectionsDir, profile.connections);
  const byKey = new Map(checked.connections.map((c) => [c.view.connection.publicKey, c]));
  showConnections({ connections: checked.connections.map((c) => c.view), strays: checked.strays }, (v) => {
    const c = byKey.get(v.connection.publicKey)!;
    return v.cloned ? `${c.items} item${c.items === 1 ? "" : "s"} verify` : "no copy";
  }, (v) => byKey.get(v.connection.publicKey)!.problems.map((p) => `${p.path}: ${p.reason}`));
  if (checked.connections.some((c) => c.problems.length > 0)) failed = true;

  if (failed) throw new Error("some files fail verification. A reader treats them as missing.");
  console.log("\nEvery file verifies.");
}

/** Prints each connection with a summary, its problems and its warnings, then the strays. */
function showConnections(
  listed: Connections,
  summary: (v: Connections["connections"][number]) => string,
  problems: (v: Connections["connections"][number]) => string[] = () => [],
): void {
  for (const v of listed.connections) {
    console.log(`${v.dir}: ${summary(v)}`);
    for (const p of problems(v)) console.log(`  ${p}`);
    for (const w of v.warnings) console.log(`  warning: ${w}`);
  }
  if (listed.strays.length > 0) {
    console.log(`Not in your profile, not read, and deleted by the next "nntp2 pull": ${listed.strays.join(", ")}`);
  }
}

async function edit(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    options: { title: { type: "string" }, message: { type: "string", short: "m" } },
    allowPositionals: true,
  });
  if (positionals.length !== 1) throw new UsageError("give exactly one content id");
  const identity = await loadKeyFile(config.keyFile);
  const { id } = ownContent(positionals[0]!, identity.publicKey);
  const title = values.title?.trim();
  if (title !== undefined && /[\r\n]/.test(title)) throw new UsageError("a title is one line");
  const text = await bodyText(values.message, "edit");
  const key = await editOwnItem(config.meDir, identity, id, {
    ...(title === undefined ? {} : { title: title === "" ? null : title }),
    body: new TextEncoder().encode(text),
  });
  console.log(formatRef(key));
  console.log(edited(key.version));
  console.log(`Nothing is published until you run "nntp2 publish".`);
}

async function remove(args: string[]): Promise<void> {
  const { positionals } = parseArgs({ args, options: {}, allowPositionals: true });
  if (positionals.length !== 1) throw new UsageError("give exactly one content id, with a version or without");
  const identity = await loadKeyFile(config.keyFile);
  const { id, version } = ownContent(positionals[0]!, identity.publicKey);
  const found =
    version === undefined
      ? await removeOwnItem(config.meDir, identity.publicKey, id)
      : await removeOwnVersion(config.meDir, identity.publicKey, id, version);
  if (!found) throw new Error(`you have no content ${version === undefined ? id : `${id}/${version}`}`);
  console.log(REMOVED);
  console.log(`Run "nntp2 publish" to publish the change.`);
}

/**
 * Parses content of the user's own: `<contentid>[/<version>]`, or a
 * reference whose public key is theirs. Someone else's is an error, not a
 * usage error: the argument was well formed.
 */
function ownContent(text: string, publicKey: string): { id: string; version?: number } {
  const [first, second, ...rest] = text.split("/");
  if (first !== undefined && ID.test(first) && rest.length === 0) {
    if (second === undefined) return { id: first };
    if (VERSION.test(second)) return { id: first, version: Number(second) };
  }
  const ref = reference(text);
  if (ref.author !== publicKey) throw new Error(`that is ${ref.author}'s content. You can change only your own.`);
  return { id: ref.id, ...(ref.version === undefined ? {} : { version: ref.version }) };
}

/** The user's own profile, or an error that says to make one. */
async function ownProfile(): Promise<Profile> {
  const identity = await loadKeyFile(config.keyFile);
  const profile = await readOwnProfile(config.meDir, identity.publicKey);
  if (profile === undefined) throw new Error(`you have no profile yet. Run "nntp2 profile --handle <h>" first.`);
  return profile;
}

/** Parses a reference given on the command line. */
function reference(text: string): Ref {
  const ref = parseRef(text);
  if (ref === undefined) {
    throw new UsageError(`${JSON.stringify(text)} is not a reference: <public key>/<contentid>[/<version>]`);
  }
  return ref;
}

/** The text after -m, else standard input. Refuses empty text. */
async function bodyText(message: string | undefined, what: string): Promise<string> {
  let text = message;
  if (text === undefined) {
    if (process.stdin.isTTY) console.error(`Type your ${what}, then press Ctrl-D on a line of its own.`);
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    text = Buffer.concat(chunks).toString("utf8");
  }
  if (text.trim() === "") throw new UsageError(`the ${what} is empty. Give its text after -m, or on standard input.`);
  return text;
}

/** Shown after every new connection. See "Trust" in the README. */
const CONNECT_NOTES = `Check that this is the public key they gave you.
A connection is public once published: anyone who reads your profile can
see whom you pull from. Nothing is published until you run "nntp2 publish".`;

async function publish(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { yes: { type: "boolean" } }, allowPositionals: false });
  const state = await publishState(config.meDir, config.keyFile);
  if (state.problems.length > 0) {
    throw new Error(`nothing was published:\n  ${state.problems.join("\n  ")}`);
  }
  if (state.changes.length === 0 && state.unpushed === 0) {
    console.log("Nothing to publish.");
    return;
  }
  if (state.changes.length > 0) {
    console.log(`To publish, from ${config.meDir}:`);
    for (const c of state.changes) console.log(`  ${c.kind.padEnd(7)}  ${c.path}  (${c.what})`);
  }
  if (state.unpushed > 0) console.log(`${state.unpushed} commit${state.unpushed === 1 ? "" : "s"} not pushed yet.`);
  console.log(`\n${WARNING}\n`);
  if (values.yes !== true) {
    if (!process.stdin.isTTY) throw new UsageError("not asking without a terminal. Pass --yes to publish.");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question("Publish? [y/N] ");
    rl.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log("Nothing was published.");
      return;
    }
  }
  const done = await publishRepository(config.meDir, config.keyFile);
  if (done.committed.length > 0) console.log(`Committed ${done.committed.length} file${done.committed.length === 1 ? "" : "s"}.`);
  console.log(done.pushed ? "Pushed. It is published." : "Nothing to push.");
}

function show(p: Profile): void {
  console.log(`public key: ${p.publicKey}`);
  console.log(`handle:     ${p.handle ?? "(none)"}`);
  console.log(`updated:    ${p.updated}`);
  for (const c of p.connections) {
    const name = c.alias ?? c.handle ?? "";
    console.log(`connection: ${c.type} ${name} ${c.publicKey} ${c.location}`);
  }
  if (p.bio !== "") console.log(`\n${p.bio}`);
}

const commands: Record<string, (args: string[]) => Promise<void>> = {
  init,
  keygen,
  profile,
  connect,
  disconnect,
  pull,
  post,
  reply,
  react,
  edit,
  remove,
  verify,
  publish,
};

const [name, ...rest] = process.argv.slice(2);
const command = name === undefined ? undefined : commands[name];
if (command === undefined) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  try {
    await command(rest);
  } catch (e) {
    console.error(`nntp2 ${name}: ${e instanceof Error ? e.message : String(e)}`);
    if (e instanceof UsageError) {
      console.error(USAGE);
      process.exitCode = 2;
    } else {
      process.exitCode = 1;
    }
  }
}
