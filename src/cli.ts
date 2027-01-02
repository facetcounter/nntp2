#!/usr/bin/env node
/**
 * The nntp2 command: `nntp2 <thing> <action>` for each verb in `src/verbs/`.
 * For each verb, this says how to read its arguments and how to print its
 * result for a person. What a verb does is in the verb.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { parseArgs } from "node:util";
import { config, root, startEnv } from "./config.ts";
import { DISCONNECTED } from "./connections.ts";
import { shellHere } from "./files.ts";
import { sameAddress, separateAddresses } from "./githubaddress.ts";
import { withReferences } from "./links.ts";
import { lineField } from "./connectionline.ts";
import { addressWord, copyKey, inTurnLines } from "./shell.ts";
import { tagUse } from "./tags.ts";
import { isStatic } from "./staticaddress.ts";
import { hasMoved, MOVE_NOTE, oldPlaceNote, OTHERS_NOTE } from "./moving.ts";
import { keepBytesOf } from "./own/bytes.ts";
import { choiceNotTold, isSentByPublish } from "./own/memory.ts";
import { ownChoices } from "./own/choice.ts";
import { edited } from "./own/items.ts";
import {
  AT_ONCE_NOTES,
  CHANGE_WITH_COMMAND,
  CHOICE_NOT_PUBLISHED,
  choicePublished,
  chosenElsewhere,
  BECOMES,
  CONNECTION_PUBLIC,
  DISCARD_NOTE,
  DISCARD_UNSURE,
  groupName,
  INDEX_NOTE,
  personName,
  EVENT_PEOPLE_NOTE,
  PRIVATE_IMAGES_NOTE,
  PRIVATE_WARNING,
  VOTE_WARNING,
  PROFILE_PUBLIC,
  acknowledgedLine,
  acknowledgeWarning,
  CONFIRMED_COPY,
  removedNote,
  type Section,
  sectionOf,
  startsGroup,
  STOP_NOTE,
  TRUST_PUBLIC,
  TRUSTMARK_NOTE,
  trustmarkLines,
  whoCanRead,
  startsAtOnce,
} from "./privacy.ts";
import { readPlaceCode, sharedPlaceNote, sharerOf } from "./placecode.ts";
import { trustOf } from "./profile.ts";
import { knowsThem, knowsYou, TO_CHOOSE } from "./trust.ts";
import { appCheck, appShow, appUpdate } from "./verbs/app.ts";
import {
  connectionCreate,
  connectionEdit,
  connectionFind,
  connectionList,
  connectionMove,
  connectionPull,
  connectionRemove,
  connectionShow,
  connectionTroubleshoot,
} from "./verbs/connection.ts";
import { eventCancel, eventCreate, eventList } from "./verbs/event.ts";
import { feedSearch, feedShow } from "./verbs/feed.ts";
import { fileGet, fileRemove } from "./verbs/file.ts";
import { NO_ADDRESS } from "./ghosts.ts";
import { PARTLY_NOTE } from "./message.ts";
import { ghostCheck, ghostFind, ghostList, ghostPreview } from "./verbs/ghost.ts";
import { groupList, groupPull, groupResume, groupSet, groupStop } from "./verbs/group.ts";
import { bucketList } from "./verbs/bucket.ts";
import { hostingCreate, hostingRemove, hostingShow } from "./verbs/hosting.ts";
import { guestCode, guestCreate, guestList, guestRemove, guestStop } from "./verbs/guest.ts";
import { identityCreate, identitySet, identityShow } from "./verbs/identity.ts";
import { itemEdit, itemFind, itemRemove } from "./verbs/item.ts";
import { memorySet, memoryShow } from "./verbs/memory.ts";
import { messageCreate } from "./verbs/message.ts";
import { motionCreate, motionList, motionPull } from "./verbs/motion.ts";
import { HEART } from "./photos.ts";
import { answerCreate, answerRemove } from "./verbs/answer.ts";
import { offerCreate, offerEdit, offerList } from "./verbs/offer.ts";
import { photoCreate } from "./verbs/photo.ts";
import { postCreate } from "./verbs/post.ts";
import { resultCreate } from "./verbs/result.ts";
import { GUEST_HOSTS } from "./guests/hosts.ts";
import { sizeText } from "./image.ts";
import { ABOUT_HOST, CONNECT_HOSTS, isConnectHost, unusedNote } from "./connect/hosts.ts";
import { repositoryConnect } from "./verbs/connect.ts";
import { repositoryJoin } from "./verbs/join.ts";
import { signInFind, signInList, signInSet } from "./verbs/signin.ts";
import { tagList } from "./verbs/tag.ts";
import { voteCreate } from "./verbs/vote.ts";
import { reactionCreate, reactionRemove } from "./verbs/reaction.ts";
import { acknowledgementCreate, acknowledgementRemove } from "./verbs/acknowledgement.ts";
import { trustmarkCreate, trustmarkRemove } from "./verbs/trustmark.ts";
import { replyCreate } from "./verbs/reply.ts";
import {
  repositoryChanges,
  repositoryCreate,
  repositoryDiscard,
  repositoryInit,
  repositoryMove,
  repositoryPublish,
  repositorySet,
  repositoryTest,
  repositoryUpgrade,
  repositoryVerify,
} from "./verbs/repository.ts";
import { keyProblem, publishedUser, Refused, SETUP, type Verb, WrongInput } from "./verbs/verb.ts";
import type {
  Answers,
  AppState,
  Check,
  ConnectionDetails,
  Connections,
  ConnectionView,
  EventView,
  Feed,
  FollowerView,
  Ghosts,
  GhostView,
  Groups,
  GroupView,
  GuestCode,
  GuestCommands,
  Guests,
  Hosting,
  MemoryView,
  ItemView,
  Motions,
  MotionView,
  MovingView,
  Publishes,
  PublishState,
  SearchResults,
  Sent,
  Status,
  OfferView,
  PhotoView,
  ThreadView,
  Troubleshooting,
  VoterView,
} from "./views.ts";

/** A mistake in how the command was called. Exits with 2 and prints how to call it. */
class UsageError extends Error {}

interface Option {
  readonly type: "string" | "boolean";
  readonly short?: string;
  readonly multiple?: boolean;
}
type Options = Readonly<Record<string, Option>>;

/** What was given on the command line: each argument by its name, and each option. */
type Given<Arg extends string, O extends Options, Last extends string = never> = { readonly [K in Arg]: string } & {
  readonly [K in Last]?: string;
} & {
  readonly [K in keyof O]?: O[K] extends { type: "boolean" }
    ? boolean
    : O[K] extends { multiple: true }
      ? string[]
      : string;
};

interface Command {
  readonly verb: Verb;
  /** How to call it, after `nntp2`. */
  readonly usage: string;
  /** What it does, in a few words. */
  readonly does: string;
  run(args: string[], json: boolean): Promise<void>;
}

/**
 * Makes the command of `verb`. The arguments and options have the names of
 * the fields of the verb's input, unless `read` turns them into one.
 */
function command<
  Input,
  Result,
  const Arg extends string = never,
  const O extends Options = Record<never, never>,
  const Last extends string = never,
>(
  verb: Verb<Input, Result>,
  how: {
    readonly does: string;
    /** The arguments that are required. */
    readonly args?: readonly Arg[];
    /** One more argument, which can be left out. */
    readonly last?: Last;
    /** Whether every argument is part of the one in `args`, with a space between them. */
    readonly joined?: true;
    readonly options?: O;
    /** The arguments and options as the usage shows them. */
    readonly usage?: string;
    /** Makes the verb's input. Undefined: there is nothing to do, and the user was told. */
    readonly read?: (given: Given<Arg, O, Last>, json: boolean) => Promise<object | undefined>;
    /**
     * For a verb that can give a question in place of doing something. Asks
     * it, and gives the input to run the verb with again. Undefined: there was
     * no question. False: the answer is no, and the user was told. `input`
     * is what the verb was run with.
     */
    readonly asks?: (result: Result, given: Given<Arg, O, Last>, input: object) => Promise<object | undefined | false>;
    readonly print: (result: Result, given: Given<Arg, O, Last>) => void | Promise<void>;
    /** For a verb that does not sign the profile each time: whether it did. */
    readonly signed?: (given: Given<Arg, O, Last>, result: Result) => boolean;
    /** Why the command fails although the verb gave a result. */
    readonly failed?: (result: Result) => string | undefined;
    /** For a verb that changes the private memory alone, and has it published by itself: whether it did. */
    readonly memoryNext?: (given: Given<Arg, O, Last>) => boolean;
    /** Whether there was nothing to change, so that nothing is said about publishing it. */
    readonly unchanged?: (result: Result) => boolean;
  },
): Command {
  const name = `${verb.thing} ${verb.action}`;
  return {
    verb,
    usage: how.usage === undefined ? name : `${name} ${how.usage}`,
    does: how.does,
    async run(args, json) {
      const given = parse<Arg, O, Last>(args, how.args ?? [], how.options, how.last, how.joined);
      const input = how.read === undefined ? given : await how.read(given, json);
      if (input === undefined) return;
      const paths = { ...config, root, startEnv };
      let result = await verb.run(paths, check(verb, input));
      // With --json nothing is asked, and the question is in what is printed. With --yes there is an answer already.
      const answered = (given as { readonly yes?: unknown }).yes === true;
      const again = json && !answered ? undefined : await how.asks?.(result, given, input);
      if (again === false) return;
      if (again !== undefined) result = await verb.run(paths, check(verb, again));
      // Once, and after the change, which can be that choice.
      if (verb.publishes === "content")
        atOnce = (await ownChoices(config.meDir, config.keyFile)).publishes === "at-once";
      // The bytes of an image are the one result that is not JSON.
      if (json && !(result instanceof Uint8Array)) console.log(JSON.stringify(result));
      else await how.print(result, given);
      const failure = how.failed?.(result);
      if (failure !== undefined) throw new Error(failure);
      if (verb.publishes === "profile" && how.signed?.(given, result) !== false) await publishProfile(json);
      // Also when nothing changed: something can still wait from the last time.
      if (atOnce) await publishAtOnce(json, how.unchanged?.(result) === true);
      else if (how.memoryNext?.(given) === true) await publishMemory(json);
    },
  };
}

/**
 * Publishes the profile, which the command just saved. The command did what it
 * was asked to when this fails, so it only says so, and exits with 0.
 */
async function publishProfile(json: boolean): Promise<void> {
  try {
    const state = await repositoryPublish.run(config, { confirm: true, only: "profile" });
    sayPublished("Published.", state, json);
  } catch (e) {
    sayNotPublished(e, `"${SETUP["not-published"]}" tries again, and so does your next change to your profile.`, json);
  }
}

/**
 * Publishes the private memory alone, for the user's other computers, once the
 * command saved a choice there that they have to follow. The choice is saved
 * when this fails, so it only says so, and exits with 0.
 */
async function publishMemory(json: boolean): Promise<void> {
  try {
    const state = await repositoryPublish.run(config, { confirm: true, only: "memory" });
    sayPublished(choicePublished(state.chosenElsewhere), state, json);
  } catch (e) {
    sayNotPublished(e, "It goes with your next publish.", json, CHOICE_NOT_PUBLISHED);
  }
}

/**
 * Says `done`, and every warning, such as that people do not get what was
 * uploaded. With `json` it says only when a choice came from another computer.
 */
function sayPublished(done: string, state: PublishState, json: boolean): void {
  if (json) {
    sayChoiceAside(state.chosenElsewhere, json);
    return;
  }
  say(done);
  for (const w of state.warnings) say(`warning: ${w}`);
  sayChosenElsewhere(state);
}

/** Says when a publish or a discard brought a choice that the user made on another computer. */
function sayChosenElsewhere({ chosenElsewhere: when }: PublishState): void {
  if (when !== undefined) say(`warning: ${chosenElsewhere(when, CHANGE_WITH_COMMAND)}`);
}

/** The same on standard error, beside a result that is about something else, or an error. */
function sayChoiceAside(when: Publishes | undefined, json: boolean): void {
  if (when === undefined) return;
  if (json) console.error(JSON.stringify({ chosenElsewhere: when }));
  else console.error(clean(`warning: ${chosenElsewhere(when, CHANGE_WITH_COMMAND)}`));
}

/**
 * Publishes what the command just saved, and everything else that waits, then
 * fetches. Fetching comes second, so that a connection that does not answer
 * holds up nothing of the user's. Neither failing is a failure of the command.
 */
async function publishAtOnce(json: boolean, unchanged: boolean): Promise<void> {
  try {
    const state = await repositoryPublish.run(config, { atOnce: true });
    // A command that changed nothing says nothing of the publish, and the choice is news all the same.
    if (unchanged) sayChoiceAside(state.chosenElsewhere, json);
    else sayPublished("Published.", state, json);
  } catch (e) {
    sayNotPublished(e, `"nntp2 repository publish" tries again, and so does the next thing you do.`, json);
  }
  try {
    const { connections } = await connectionPull.run(config);
    if (json) return;
    for (const { dir, unreachable, warnings } of connections) {
      // The first is why. The others are there with every list.
      if (unreachable) console.error(clean(`warning: ${dir}: ${warnings[0]}`));
    }
  } catch (e) {
    if (!json) console.error(clean(`warning: could not fetch: ${e instanceof Error ? e.message : String(e)}`));
  }
}

/** Says on standard error that what was `saved` is not published, why, and what `triesAgain`. */
function sayNotPublished(e: unknown, triesAgain: string, json: boolean, saved?: string): void {
  const why = e instanceof Error ? e.message : String(e);
  if (json) {
    console.error(JSON.stringify({ notPublished: why }));
    return;
  }
  console.error(clean(saved === undefined ? `Saved, and not published yet: ${why}` : `${saved} ${why}`));
  console.error(triesAgain);
}

/** Whether the user chose to publish everything as they do it. Known once a verb that `publishes` content has run. */
let atOnce = false;

/** The arguments and options, or a `UsageError` if they are not the ones the command takes. */
function parse<Arg extends string, O extends Options, Last extends string>(
  args: string[],
  names: readonly Arg[],
  options: O | undefined,
  last: Last | undefined,
  joined = false,
): Given<Arg, O, Last> {
  let parsed;
  try {
    parsed = parseArgs({ args, options: { ...options, json: { type: "boolean" } }, allowPositionals: true });
  } catch (e) {
    throw new UsageError(e instanceof Error ? e.message : String(e));
  }
  const { values } = parsed;
  const positionals = joined && parsed.positionals.length > 0 ? [parsed.positionals.join(" ")] : parsed.positionals;
  // How to print, and no part of the input.
  delete values.json;
  const all = [...names, ...(last === undefined ? [] : [last])];
  if (positionals.length < names.length || positionals.length > all.length) {
    const most = last === undefined ? "" : `, and ${last} if you like`;
    throw new UsageError(
      all.length === 0 ? "it takes no arguments, only options" : `give exactly: ${names.join(", ")}${most}`,
    );
  }
  const found = positionals.map((value, i) => [all[i], value]);
  return { ...values, ...Object.fromEntries(found) } as Given<Arg, O, Last>;
}

/** The verb's own check of its input. What it refuses is a mistake in the arguments. */
function check<Input>(verb: Verb<Input>, given: object): Input {
  try {
    return verb.input(given);
  } catch (e) {
    if (e instanceof Refused) throw new UsageError(e.message);
    throw e;
  }
}

/** Text a person writes: after `-m`, or on standard input. */
const MESSAGE = { message: { type: "string", short: "m" } } as const;

/** Everyone in a group but the user. */
const WITH = { with: { type: "string", multiple: true } } as const;

/**
 * Adds the `text` to the rest of a verb's input: `message`, else standard
 * input. Checks the rest first, so that nobody types a text for nothing.
 */
async function withText(verb: Verb, rest: object, message: string | undefined): Promise<object> {
  if (message !== undefined) return { ...rest, text: message };
  check(verb, { ...rest, text: "-" });
  const end = process.platform === "win32" ? "Ctrl-Z and then Enter" : "Ctrl-D";
  if (process.stdin.isTTY) console.error(`Type the text, then press ${end} on a line of its own.`);
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return { ...rest, text: Buffer.concat(chunks).toString("utf8") };
}

/**
 * Asks for a secret for each of `labels`, without showing what is typed. With
 * no terminal, reads one from each line of standard input.
 */
async function secretLines(labels: readonly string[], json: boolean): Promise<string[]> {
  const asks = process.stdin.isTTY;
  if (asks && json) throw new UsageError("--json does not ask. Give it on standard input.");
  const nowhere = new Writable({ write: (_chunk, _encoding, done) => done() });
  const rl = createInterface({ input: process.stdin, output: nowhere, terminal: asks, historySize: 0 });
  try {
    // One reader for all of them, so that two lines pasted at once are both read.
    const lines = rl[Symbol.asyncIterator]();
    const given: string[] = [];
    for (const label of labels) {
      if (asks) process.stderr.write(`${label}: `);
      const { value, done } = await lines.next();
      if (asks) process.stderr.write("\n");
      if (done === true) throw new UsageError(`nothing was given for: ${label}. Nothing was kept.`);
      given.push(value);
    }
    if (asks) return given;
    for (let next = await lines.next(); next.done !== true; next = await lines.next()) {
      if (next.value.trim() !== "")
        throw new UsageError(`give ${labels.length === 1 ? "one line" : "two lines"} and no more. Nothing was kept.`);
    }
    return given;
  } finally {
    rl.close();
  }
}

/**
 * Takes out the characters that control a terminal. What is printed can be
 * other people's text, and an escape sequence in it could hide or forge what
 * the terminal shows.
 */
function clean(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/[^\P{Cc}\n\t]/gu, "�");
}

/** Prints text for a person. Everything but JSON and the bytes of an image goes through here. */
function say(text: string): void {
  console.log(clean(text));
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

const NOT_PUBLISHED = `Nothing is published until you run "nntp2 repository publish".`;
/** Says that a change waits to be published, unless it is about to be. */
function sayWaits(what = NOT_PUBLISHED): void {
  if (!atOnce) say(what);
}
const PUBLISH_CHANGE = `Run "nntp2 repository publish" to publish the change.`;
const SIGNED_PROFILE = `Signed and saved. ${PROFILE_PUBLIC}`;

/** Says what was signed: its key, what to know about who can read it, and whether it is published. */
function saySigned({ key, notes = [] }: { readonly key: string; readonly notes?: readonly string[] }): void {
  say(key);
  for (const note of notes) say(note);
  say(atOnce ? "Signed and saved." : `Signed and saved. ${NOT_PUBLISHED}`);
}

/** Shown before every publish. See "Published is permanent" in the content skill. */
const WARNING = `Publishing is permanent. Anyone can copy what you publish, and you
cannot take those copies back. Removing something later only changes
what your own repository serves from then on.`;

/** Shown after every new connection. See "Trust" in the README. */
const CONNECT_NOTES = `Check that this is the public key they gave you.
${CONNECTION_PUBLIC}`;

/** Says what to run next, until the user is set up. */
function sayNext({ stage, committedKey, keyFile, publicKey }: Status): void {
  if (committedKey !== undefined) say(keyProblem(committedKey, keyFile, publicKey));
  // Not at `wrong-key`: it would write over a key file that may be the only copy.
  if (stage === "no-key" && committedKey !== undefined) say(`Next, run:\n\n${copyKey(keyFile, shellHere())}`);
  else if (stage !== "ready" && stage !== "wrong-key") say(`Next, run "${SETUP[stage]}".`);
}

/** Says where the new clone is, and what is next. */
function sayCloned(status: Status): void {
  const what = isStatic(status.location ?? "") ? "is made, and people will read you at" : "is a clone of";
  say(`${status.meDir} ${what} ${status.location}. Git ignores your key file there.`);
  say(NOT_PUBLISHED);
  sayNext(status);
}

function sayStatus(status: Status): void {
  const { publicKey, profile, location, unreadableOrigin, branch, meDir } = status;
  say(`public key: ${publicKey ?? "(none)"}`);
  say(`handle:     ${profile?.handle ?? "(none)"}`);
  if (status.stage !== "no-repo") {
    say(`repository: ${meDir}, published to ${location ?? unreadableOrigin ?? "nowhere: it has no origin"}`);
  }
  if (status.destination?.sharedBy !== undefined) say(`shared:     ${sharedPlaceNote(status.destination.sharedBy)}`);
  if (status.moving !== undefined) say(`moving:     what you publish goes to ${status.moving.from} too`);
  if (branch !== undefined) say(`branch:     ${branch}`);
  if (status.publishes === "at-once") say("publishes:  everything you do, at once");
  if (profile !== undefined) say(`updated:    ${profile.updated}`);
  if (profile !== undefined && profile.bio !== "") say(`\n${profile.bio}`);
  if (status.moving !== undefined) sayMoving(status.moving);
  if (unreadableOrigin !== undefined) {
    say("\nPeople read you over HTTPS, and that is an SSH address. To give them one, run:");
    say(separateAddresses(meDir, unreadableOrigin, shellHere()));
  }
  sayNext(status);
}

/** Prints what a test of an address found, and what to do about it. */
function sayChecks(title: string, checks: readonly Check[]): void {
  say(title);
  const under = " ".repeat(9);
  for (const { name, result, detail, fix } of checks) {
    say(`${result.padEnd(7)}  ${name}: ${detail}`);
    if (fix !== undefined) say(`${under}${fix.replaceAll("\n", `\n${under}`)}`);
  }
}

/** The failure of a command that tested an address, or undefined when nothing stops what it is for. */
const somethingWrong = ({ checks }: Troubleshooting): string | undefined =>
  checks.some((c) => c.result === "problem") ? "found something to put right" : undefined;

/** Prints who still reads the user at the old place, and how to end the move. */
function sayMoving({ told, stillThere }: MovingView): void {
  if (!told) say("\nYour old place does not have your new address yet.");
  say(
    `\nOf your connections, still reading you at the old place: ${stillThere.map((c) => c.name).join(", ") || "nobody"}`,
  );
  say(OTHERS_NOTE);
  say('To stop publishing there, run "nntp2 repository move --finish".');
}

/** Says who has moved, in one line, with what to run. Nothing when nobody has. */
function sayMoved(names: readonly string[]): void {
  if (names.length === 0) return;
  const next =
    names.length === 1
      ? `To read them there, run: nntp2 connection move ${names[0]}`
      : '"nntp2 connection list" says how to read each of them there.';
  say(`\n${hasMoved(names)} ${next}`);
}

/** When someone was last fetched, and when a fetch last brought something from them. */
function fetchedText({ fetchedAt, brought }: ConnectionView): string {
  if (fetchedAt === undefined) return "not fetched";
  return `fetched ${fetchedAt}${brought === undefined ? "" : `, last brought something ${brought.last}`}`;
}

/** Prints each connection with a summary, its problems and its warnings, then the strays. */
function sayConnections(
  listed: Connections,
  summary: (v: ConnectionView) => string = fetchedText,
  problems: (v: ConnectionView) => string[] = () => [],
): void {
  for (const v of listed.connections) {
    say(`${v.dir}: ${summary(v)}`);
    for (const p of problems(v)) say(`  ${p}`);
    for (const w of v.warnings) say(`  warning: ${w}`);
    if (v.moved !== undefined) {
      say(`  ${v.dir} publishes somewhere else now: ${v.moved}`);
      say(`  To read them there, run: nntp2 connection move ${v.dir}`);
    }
    for (const { name, location } of v.elsewhere ?? []) {
      say(`  ${name} reads ${v.dir} at ${location}`);
      say(`  To try there, run: nntp2 connection move ${v.dir} ${addressWord(location, shellHere())}`);
    }
  }
  if (listed.strays.length > 0) {
    say(`Not in your profile, not read, and deleted by the next "nntp2 connection pull": ${listed.strays.join(", ")}`);
  }
}

/** What `--trust` says, as the verb takes it: "none" is null. Anything else but a number goes on, and the verb refuses it. */
const trustArg = (text: string): unknown => (text === "none" ? null : /^\d+(\.\d+)?$/.test(text) ? Number(text) : text);

/** Prints your connections, or how to add one. */
function sayYourConnections(listed: Connections): void {
  if (listed.connections.length === 0) {
    say(`You have no connections. Add one with "nntp2 connection create <location>".`);
  }
  sayConnections(listed);
}

const isPublished = (state: PublishState) =>
  state.changes.length === 0 && state.unpushed === 0 && state.moving?.behind !== true && !state.olderCopies;

/** The warning of each section of what is not published. */
const WARNINGS: Readonly<Record<Section, string>> = {
  public: WARNING,
  private: `${PRIVATE_WARNING} ${PRIVATE_IMAGES_NOTE}`,
};

/**
 * Prints what is not published, the public and the private apart, and what to
 * know before publishing it. With `warn`, each has its warning after it.
 * `nothing` is what to say when nothing waits.
 */
function sayChanges(state: PublishState, warn = false, nothing = "Nothing to publish."): void {
  if (isPublished(state)) say(nothing);
  else say(`To publish, from ${config.meDir}:`);
  for (const section of ["public", "private"] as const) {
    const { changes, unpushed, empty } = sectionOf(state, section);
    if (empty) continue;
    say(section === "public" ? "\nPublic:" : "\nPrivate:");
    for (const c of changes) say(`  ${c.kind.padEnd(7)}  ${c.path}  (${c.what})`);
    if (unpushed > 0) say(`  ${count(unpushed, "commit")} not pushed yet`);
    if (section === "public" && state.unpushedProfile) say("  your profile is in what was not pushed");
    if (warn) say(`\n${WARNINGS[section]}`);
  }
  if (!isPublished(state)) say("");
  if (!isPublished(state) && state.moving !== undefined) {
    say(`You are moving, so it goes to both places: ${state.moving.to} and ${state.moving.from}`);
  }
  if (config.branch !== undefined) say(`On the branch ${config.branch}.`);
  for (const w of state.warnings) say(`warning: ${w}`);
  if (state.older > 0) {
    say(`${count(state.older, "file")} of yours in an older format. "nntp2 repository upgrade" brings them forward.`);
  }
}

/**
 * At most how many columns `char` takes in a terminal. A few from U+1100 up
 * take one and count as two here, which only makes a line shorter.
 */
function columnsOf(char: string): number {
  const code = char.codePointAt(0)!;
  return code < 0x1100 || (code >= 0x2010 && code <= 0x2027) ? 1 : 2;
}

/** Breaks a line of text into parts that each fit in `width` columns, at a space where there is one. */
function wrap(line: string, width: number): string[] {
  const parts: string[] = [];
  let part = "";
  let used = 0;
  for (const char of line.replaceAll("\t", "    ")) {
    const columns = columnsOf(char);
    if (used + columns > width && part !== "") {
      const space = char === " " ? part.length : part.lastIndexOf(" ") + 1;
      const end = space === 0 ? part.length : space;
      parts.push(part.slice(0, end));
      part = part.slice(end);
      used = [...part].reduce((sum, c) => sum + columnsOf(c), 0);
    }
    part += char;
    used += columns;
  }
  return [...parts, part];
}

const startOf = (publicKey: string) => `${publicKey.slice(0, 16)}…`;

/** Whether a thread has `id`, `<public key>/<contentid>`, anywhere in it, as an item or a placeholder. */
function holds(thread: ThreadView, id: string): boolean {
  const next = [thread];
  for (let t = next.pop(); t !== undefined; t = next.pop()) {
    if (t.missing?.ref === id || t.item?.key.startsWith(`${id}/`)) return true;
    // Not `push(...)`: a stranger decides how many replies there are.
    for (const reply of t.replies) next.push(reply);
  }
  return false;
}

/** Who wrote an item. A ghost is marked, and so is a connection that answers ghosts, with how many they answered in the last fetch that brought something from them. */
function whoWrote({ author, name, ghost, followed }: ItemView, ghosts: Feed["ghosts"]): string {
  if (ghost) return `👻 ${asFollowed(author, followed)}`;
  const of = ghosts[author];
  const mark = of === undefined ? "" : of.latest === 0 ? " 👻" : ` 👻 ${of.latest}`;
  return `${name ?? startOf(author)}${mark}`;
}

/** What to call a ghost: a name that a connection has for them is always said to be that connection's. */
function asFollowed(publicKey: string, follower: FollowerView | undefined): string {
  const theirs = follower?.handle ?? follower?.alias;
  return theirs === undefined
    ? startOf(publicKey)
    : `${theirs}, as ${follower!.name ?? startOf(follower!.publicKey)} follows them`;
}

/** What `who` has someone down as, in a sentence. */
function followsThem(who: string, { handle, alias }: Pick<FollowerView, "handle" | "alias">): string {
  const as = handle === undefined ? "" : ` as ${handle}`;
  return `${who} follows them${as}${alias === undefined ? "" : `, and calls them ${alias}`}`;
}

/** What `who`, who follows a ghost, says about how well they know them, and since when they have followed them. */
function sayHowWell(who: string, { trust, since }: Pick<FollowerView, "trust" | "since">): void {
  if (trust !== undefined) say(`  ${knowsThem(who, trust)}`);
  if (since !== undefined) say(`  ${who} has followed them since ${since}.`);
}

const span = ({ first, latest }: Answers) => (first === latest ? `on ${latest}` : `from ${first} to ${latest}`);

/** Prints one ghost of the connection called `who`: what is known about them, then what that connection answered. */
function sayGhost(who: string, ghost: GhostView, width: number): void {
  const { publicKey, line, others, located, answered, answers, threads, copiedFrom, problem } = ghost;
  say(`👻 ${publicKey}`);
  say(line === undefined ? `  ${who} does not follow them` : `  ${followsThem(who, line)}`);
  if (line !== undefined) sayHowWell(who, line);
  if (line !== undefined) say(`  type ${line.type}, at ${line.location}`);
  for (const other of others) {
    const name = other.name ?? startOf(other.publicKey);
    say(`  ${followsThem(name, other)}`);
    sayHowWell(name, other);
  }
  if (!located) say("  None of your connections says where they publish.");
  if (answered.count > 0) say(`  ${count(answered.count, "answer")} from ${who} to them, ${span(answered)}`);
  if (answers.count > 0) say(`  ${count(answers.count, "answer")} from them to ${who}, ${span(answers)}`);
  if (copiedFrom !== undefined) say(`  Their copy was read from ${copiedFrom}`);
  if (problem !== undefined) say(`  warning: ${problem}`);
  for (const t of threads)
    say(
      threadLines(t, width - 4)
        .map((l) => `    ${l}`)
        .join("\n"),
    );
}

/** Prints what is known about one connection. Times are as each profile and item claims. */
function sayConnection({ connection: v, since, theirs, answered, answers }: ConnectionDetails): void {
  const who = v.dir;
  const trust = trustOf(v.connection);
  say(who);
  say(`  public key: ${v.connection.publicKey}`);
  say(trust === undefined ? "  You say nothing about how well you know them." : `  You say: ${TO_CHOOSE[trust]}.`);
  if (since !== undefined) say(`  You have followed them since ${since}.`);
  if (theirs === undefined) say("  Their profile could not be read, so whether they follow you is not known.");
  else if (!theirs.follows) say(`  ${who} does not follow you.`);
  else say(theirs.since === undefined ? `  ${who} follows you.` : `  ${who} has followed you since ${theirs.since}.`);
  if (theirs?.trust !== undefined) say(`  ${knowsYou(who, theirs.trust)}`);
  if (answered.count > 0) say(`  ${count(answered.count, "answer")} from you to ${who}, ${span(answered)}`);
  if (answers.count > 0) say(`  ${count(answers.count, "answer")} from ${who} to you, ${span(answers)}`);
}

/** Prints everyone a connection answers or follows, whom the user does not follow. */
function sayGhosts({ connection, ghosts }: Ghosts): void {
  const who = connection.name ?? startOf(connection.publicKey);
  if (ghosts.length === 0) say(`${who} answers and follows nobody whom you do not.`);
  ghosts.forEach((ghost, i) => {
    if (i > 0) say("");
    sayGhost(who, ghost, widthOf());
  });
}

/** Prints one group: who is in it, what is wrong, and its messages, each text with a bar before it. */
function sayGroup(group: GroupView): void {
  say(`${groupName(group)}${group.reading ? "" : "  (not reading)"}`);
  if (group.title !== undefined) say(`  title: ${group.title}`);
  for (const p of group.people) say(`  ${p.publicKey}  ${personName(p)}`);
  for (const w of group.warnings) say(`  warning: ${w}`);
  const names = new Map(group.people.map((p) => [p.publicKey, personName(p)]));
  for (const { key, author, mine, created, edited, text, links, groupTitle, partly, unpublished } of group.messages) {
    const marks = [edited ? "  (edited)" : "", unpublished === true ? "  (not published yet)" : ""].join("");
    say(`\n  ${mine ? "you" : names.get(author)}  ${created}  ${key}${marks}`);
    if (groupTitle !== undefined) say("  changed the group's title to:");
    const shown = links === undefined ? text : withReferences(text);
    for (const line of clean(shown.trimEnd()).split("\n")) {
      for (const part of wrap(line, widthOf() - 4)) say(`  | ${part}`.trimEnd());
    }
    if (partly === true) say(`  ${PARTLY_NOTE}`);
  }
}

/** Prints what a search found: who wrote each and when, then the title or the line with a bar before it, then its key. */
function sayFound({ results, found }: SearchResults): void {
  if (found === 0) say("Nothing found");
  for (const { kind, author, name, created, title, line, key, ...result } of results) {
    say(`${kind}  ${name ?? startOf(author)}  ${created}${result.private ? "  (private)" : ""}`);
    for (const part of wrap(clean(title ?? line), widthOf() - 4)) say(`  | ${part}`.trimEnd());
    say(`  ${key}`);
  }
  if (found > results.length) say(`Showing the latest ${results.length} of ${found}. Add a word to see fewer.`);
}

/** Prints what is wrong with the private memory, if anything is. */
function sayMemoryProblem({ memoryProblem }: { readonly memoryProblem?: string }): void {
  if (memoryProblem !== undefined) say(`warning: ${memoryProblem}`);
}

/** Prints what is in the private memory, each part as JSON. */
function sayMemory({ memory, problem }: MemoryView): void {
  if (problem !== undefined) say(`warning: ${problem}`);
  const parts = Object.entries(memory);
  if (parts.length === 0) say("nntp2 remembers nothing about you yet.");
  for (const [name, value] of parts) say(`${name}: ${JSON.stringify(value, undefined, 2)}`);
}

/** What the JSON in an argument says. The error has none of it: it is private. */
function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new UsageError("the value is not JSON");
  }
}

/** Prints every group, the one with the latest message first. */
function sayGroups({ groups }: Groups): void {
  if (groups.length === 0) say(`You have no messages. Send one with "nntp2 message create --with <who>".`);
  groups.forEach((group, i) => {
    if (i > 0) say("");
    sayGroup(group);
  });
}

/** How wide to print. Into a pipe there is no width to ask for, and what reads it may be a pager in a terminal. */
const widthOf = () => process.stdout.columns || 80;

/**
 * The lines of one photo: who posted it, when, and its key, then what the
 * picture shows and its caption, each with a bar as the text of a thread has,
 * and how many hearts it has.
 */
function photoLines({ item, alt, caption, hearts }: PhotoView, width: number): string[] {
  const lines = [`${whoWrote(item, {})}  ${item.created}  ${item.key}`];
  const shown = [`[photo: ${alt === "" ? "no description" : alt}]`, ...(caption === "" ? [] : [caption])];
  for (const line of clean(shown.join("\n")).split("\n")) {
    for (const part of wrap(line, width - 2)) lines.push(`| ${part}`.trimEnd());
  }
  lines.push(`${HEART} ${hearts.count}`);
  return lines;
}

/** How an offer stands, in words. A time is printed as it is, in UTC. */
function offerStands({ state, until }: OfferView): string {
  if (state === "ended") return `ended ${until}`;
  const ends = until === undefined ? "" : `, until ${until}`;
  return `${state === "available" ? "available" : "not available"}${ends}`;
}

/**
 * The lines of one offer: its kind, who offers it, how it stands, how many
 * are interested, and its key, then its title with a bar, as the text of a
 * thread has, and the next of its events. When it is listed for a `tag` that only a reply to it has, a
 * line says so.
 */
function offerLines(offer: OfferView, width: number, tag?: string): string[] {
  const { item, kind, interested, dates = [] } = offer;
  const keen = interested === undefined ? [] : [`${interested.count} interested`];
  const head = [kind, whoWrote(item, {}), offerStands(offer), ...keen, item.key].join("  ");
  const title = wrap(clean(item.title ?? ""), width - 2).map((part) => `| ${part}`.trimEnd());
  const inReply = tag !== undefined && !item.tags.includes(tag);
  // Nobody can come to one that is cancelled.
  const next = dates.find(({ state }) => state === "coming");
  const soonest = next === undefined ? [] : [`Next event: ${timesOf(next)}  ${next.item.key}`];
  return [head, ...title, ...soonest, ...(inReply ? [`A reply to it has #${tag}.`] : [])];
}

/** When an event is, with its end when it has one. The times are printed as they are, in UTC. */
const timesOf = ({ when, ends }: EventView): string => (ends === undefined ? when : `${when} to ${ends}`);

/**
 * The lines of one event: when it is, who it is by, how it stands, how many
 * gave each answer, and its key, then its title with a bar, and the offer that
 * it is attached to. A private one says who it is for, and who did not answer. For `tag`, as in `offerLines`.
 */
function eventLines(event: EventView, width: number, tag?: string): string[] {
  const { item, state, offer, yes, maybe, no, invited = [], waiting = [], warnings = [] } = event;
  const answers = `yes ${yes.count}, maybe ${maybe.count}, no ${no.count}`;
  const head = [timesOf(event), whoWrote(item, {}), state, answers, item.key].join("  ");
  const title = wrap(clean(item.title ?? ""), width - 2).map((part) => `| ${part}`.trimEnd());
  const inReply = tag !== undefined && !item.tags.includes(tag);
  const named = offer?.title === undefined ? "an offer that is not here" : `“${clean(offer.title)}”`;
  const part = offer === undefined ? [] : wrap(`Part of ${named}`, width - 2).map((part) => `| ${part}`.trimEnd());
  const readers = whoCanRead(item);
  const silent = invited.filter((p) => waiting.includes(p.publicKey)).map(personName);
  return [
    head,
    ...title,
    ...part,
    ...(readers === undefined ? [] : [`Private. ${clean(readers)}`]),
    ...(silent.length === 0 ? [] : [`No answer yet: ${clean(new Intl.ListFormat("en").format(silent))}.`]),
    ...warnings.map((warning) => `warning: ${clean(warning)}`),
    ...(inReply ? [`A reply to it has #${tag}.`] : []),
  ];
}

/**
 * The lines of one thread: who wrote it, when, and its key, then the text,
 * with the replies indented under it. The text has a bar before each line,
 * so that no text can pass for the line that says who wrote something. A
 * line is broken here to fit in `width`, because the terminal would start the
 * rest of it at the left edge, with no bar. Replies are indented to half the
 * width and no further. `ghosts` is the feed's: it marks each connection that
 * answers people you do not follow.
 */
function threadLines(
  { item, missing, toVersion, reactions, acknowledgements = [], trustmarks, replies, motion }: ThreadView,
  width: number,
  ghosts: Feed["ghosts"] = {},
  depth = 0,
): string[] {
  const who = item === undefined ? (missing!.name ?? startOf(missing!.author)) : whoWrote(item, ghosts);
  const indent = "    ".repeat(Math.min(depth, Math.floor(width / 8)));
  const lines: string[] = [];
  const standIn = missing?.ghost;
  if (standIn !== undefined) {
    if (standIn.earlier) lines.push("Earlier replies may be missing.");
    lines.push(
      `👻 ${asFollowed(missing!.author, standIn.followed)}  ${missing!.ref}  ${standIn.top ? "something" : "a reply"} by someone you do not follow`,
    );
    if (standIn.problem !== undefined) lines.push(standIn.problem);
    else if (!standIn.located) lines.push(NO_ADDRESS);
  } else if (item === undefined && motion !== undefined) {
    lines.push(`${who}  ${missing!.ref}  a vote that was removed`);
  } else if (item === undefined) {
    lines.push(`${who}  ${missing!.ref}  not here: removed, not fetched, or from someone you have no connection to`);
  } else {
    const notes = [item.edited ? "edited" : "", toVersion === undefined ? "" : `to version ${toVersion}`];
    const marks = notes.filter((n) => n !== "").map((n) => `  (${n})`);
    lines.push(`${who}  ${item.created}  ${item.key}${marks.join("")}`);
    const readers = whoCanRead(item);
    if (readers !== undefined) lines.push(`Private. ${readers}`);
    if (motion === undefined) {
      const text = item.links === undefined ? item.text : withReferences(item.text!);
      const shown = [...(item.title === undefined ? [] : [item.title]), text?.trimEnd() ?? `[${item.type}]`];
      for (const line of clean(shown.join("\n")).split("\n")) {
        for (const part of wrap(line, width - indent.length - 2)) lines.push(`| ${part}`.trimEnd());
      }
    }
  }
  if (motion !== undefined) for (const line of motionLines(motion, width - indent.length)) lines.push(line);
  const marked = trustmarkLines(trustmarks);
  for (const line of [marked.shown, marked.other]) if (line !== undefined) lines.push(line);
  if (reactions.length > 0) lines.push(reactions.map((r) => `${r.emoji} ${r.count}`).join("  "));
  const acknowledged = acknowledgedLine(acknowledgements);
  if (acknowledged !== undefined) lines.push(acknowledged);
  const all = lines.map((line) => indent + line);
  // Not `push(...)`: a long text has more lines than a call can have arguments.
  for (const reply of replies) for (const line of threadLines(reply, width, ghosts, depth + 1)) all.push(line);
  return all;
}

/** Who someone is, in a list of voters. */
const voterName = ({ name, publicKey, me }: VoterView) => (me ? "you" : (name ?? startOf(publicKey)));

/** One motion: the question, the options with their votes, the outcome, what is odd, and what the user can do. */
function motionLines(m: MotionView, width: number): string[] {
  const lines: string[] = [];
  const text = (t: string) => {
    for (const line of clean(t).split("\n"))
      for (const part of wrap(line, width - 2)) lines.push(`| ${part}`.trimEnd());
  };
  text([m.title, m.text.trimEnd()].filter((t) => t !== "").join("\n"));
  const early = m.over && Date.parse(m.closes) > Date.now();
  lines.push(
    early
      ? `Everyone has voted, so voting is over before ${m.closes}.`
      : `Voting ${m.over ? "closed" : "closes"} at ${m.closes}.`,
  );
  if (m.private) lines.push("Only the voters can read it.");
  const names = (voters: readonly VoterView[]) => (voters.length === 0 ? "" : `  ${voters.map(voterName).join(", ")}`);
  const labels = [...m.options.map((o, i) => `${i + 1}. ${o.text}`), "Abstain"];
  const pad = Math.min(Math.max(...labels.map((l) => [...l].length)), 40);
  m.options.forEach((o, i) => lines.push(`  ${labels[i]!.padEnd(pad)}  ${o.count}${names(o.voters)}`));
  lines.push(`  ${"Abstain".padEnd(pad)}  ${m.abstain.length}${names(m.abstain)}`);
  if (m.notVoted.length > 0) lines.push(`Not voted:${names(m.notVoted)}`);
  if (m.required.length > 0) lines.push(`Required:${names(m.required)}`);
  lines.push(m.outcome);
  if (m.signing !== undefined) lines.push(m.signing);
  for (const note of m.notes) lines.push(note);
  if (m.broken !== undefined) {
    lines.push("This vote is broken. The count above still stands, and you can start the vote again:");
    for (const why of m.broken) lines.push(`  ${why}`);
  }
  if (m.todo === "vote") lines.push(`To vote: nntp2 vote create ${m.key} --choice <n>|abstain`);
  if (m.todo === "sign") lines.push(`To sign the result: nntp2 result create ${m.key}`);
  return lines.flatMap((line) => (line.startsWith("| ") ? [line] : wrap(line, width)));
}

/** The votes that wait for the user, each with what to run. */
function waitingLines(threads: readonly ThreadView[]): string[] {
  return threads.flatMap(({ motion: m }) =>
    m?.todo === undefined
      ? []
      : [
          m.todo === "vote"
            ? `A vote waits for you: "${m.title}". nntp2 vote create ${m.key} --choice <n>|abstain`
            : `A result waits for your signature: "${m.title}". nntp2 result create ${m.key}`,
        ],
  );
}

/** What a publish sends when nothing waits. */
const ONLY_MEMORY =
  "Nothing waits to be published. This sends only your private memory, sealed again. Nobody can open it without your key.";

/**
 * Shows what a publish would publish, and asks. With nothing that waits, that
 * is the private memory. Returns the input of the verb, or undefined when there
 * is nothing at all to send or the answer is no.
 */
async function confirmPublish(yes: boolean, json: boolean): Promise<{ confirm: true; shown: string } | undefined> {
  if (json && !yes) throw new UsageError("--json does not ask. Pass --yes to publish.");
  // Before the files are checked: one that git changed would stop the publish.
  await keepBytesOf(config.meDir, config.keyFile);
  const state = await repositoryChanges.run(config);
  const agreed = { confirm: true, shown: state.hash } as const;
  if (json) return agreed;
  if (state.problems.length > 0) throw new Error(`nothing was published:\n  ${state.problems.join("\n  ")}`);
  const onlyMemory = isPublished(state) && (await isSentByPublish(config.meDir, config.keyFile));
  sayChanges(state, true, onlyMemory ? ONLY_MEMORY : undefined);
  if (isPublished(state) && !onlyMemory) return undefined;
  if (state.changes.length > 0) say(INDEX_NOTE);
  if (yes || (await agrees("Publish?", "publish"))) return agreed;
  say("Nothing was published.");
  return undefined;
}

/**
 * Shows what becomes of each change that is not published, and asks. Returns
 * the input of the verb, or undefined when there is nothing to discard or the
 * answer is no.
 */
async function confirmDiscard(yes: boolean, json: boolean): Promise<{ confirm: true; shown: string } | undefined> {
  if (json && !yes) throw new UsageError("--json does not ask. Pass --yes to discard.");
  await keepBytesOf(config.meDir, config.keyFile);
  const { hash, discards } = await repositoryChanges.run(config);
  const agreed = { confirm: true, shown: hash } as const;
  if (json) return agreed;
  if (discards.length === 0) {
    say("Nothing to discard.");
    return undefined;
  }
  const list = (unsure: boolean) => {
    for (const d of discards.filter((d) => (d.unsure === true) === unsure)) {
      say(`  ${d.path}  (${d.what}): ${BECOMES[d.becomes]}`);
    }
  };
  say(`To discard, in ${config.meDir}:`);
  list(false);
  if (discards.some((d) => d.unsure)) {
    say(`\n${DISCARD_UNSURE} If not:`);
    list(true);
  }
  say(`\n${DISCARD_NOTE}`);
  if (yes || (await agrees("Discard all of it?", "discard it"))) return agreed;
  say("Nothing was discarded.");
  return undefined;
}

/**
 * Shows what publishing at once means, and what would go out now, and asks.
 * Returns the input of the verb, or undefined when the answer is no.
 */
async function confirmAtOnce(
  yes: boolean,
  json: boolean,
): Promise<{ publish: string; confirm: true; shown: string } | undefined> {
  if (json && !yes) throw new UsageError("--json does not ask. Pass --yes to publish at once from now on.");
  // Before anything is asked: it is refused until setting up is done.
  await publishedUser(config);
  await keepBytesOf(config.meDir, config.keyFile);
  const state = await repositoryChanges.run(config);
  const agreed = { publish: "at-once", confirm: true, shown: state.hash } as const;
  if (json) return agreed;
  // The verb says what stops it.
  if (state.problems.length > 0) return agreed;
  sayChanges(state, true);
  for (const note of AT_ONCE_NOTES) say(`\n${note}`);
  if (yes || (await agrees("Publish everything at once from now on?", "choose it"))) return agreed;
  say("Nothing was changed.");
  return undefined;
}

/** Says what removing something left behind, and how to publish that, unless there is nothing to publish. */
function sayRemoved(sent: Sent): void {
  say(removedNote(sent));
  if (sent !== "no") sayWaits(PUBLISH_CHANGE);
}

/**
 * Asks before the profile is published by itself. The first time makes the
 * public key public, for good. Says whether to go on.
 */
async function confirmProfile(yes: boolean, json: boolean): Promise<boolean> {
  if (json && !yes) throw new UsageError("--json does not ask. Pass --yes to publish your profile.");
  if (yes) return true;
  say(`This publishes your profile. ${PROFILE_PUBLIC}`);
  return agrees("Publish it?", "publish it");
}

/** Asks before the private memory is published by itself. Says whether to go on. */
async function confirmMemory(yes: boolean, json: boolean): Promise<boolean> {
  if (json && !yes) throw new UsageError("--json does not ask. Pass --yes to publish your private memory.");
  if (yes) return true;
  say("This publishes your private memory, and nothing else. Nobody can open it without your key.");
  return agrees("Publish it?", "publish it");
}

/** Asks at the terminal. Only a yes is a yes. `what` is what `--yes` would do without asking. */
async function agrees(question: string, what: string): Promise<boolean> {
  if (!process.stdin.isTTY) throw new UsageError(`not asking without a terminal. Pass --yes to ${what}.`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [y/N] `);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

/** Prints which version this is, what is new, and what stops an update. */
function sayApp(state: AppState): void {
  const { version, branch, origin, commit, date, checkedAt, updates, target, blocked, commands } = state;
  say(`code:    ${state.root}`);
  say(`version: ${version ?? "(not known)"}${branch === undefined ? "" : ` on ${branch}`}`);
  say(`commit:  ${commit === undefined ? "(not known)" : `${commit.slice(0, 12)}, ${date}`}`);
  say(`origin:  ${origin ?? "(none)"}${checkedAt === undefined ? "" : `, last asked ${checkedAt}`}`);
  if (target === undefined) {
    say(`\nNothing new that is known of. "nntp2 app check" asks.`);
    return;
  }
  say(`\nA new version of nntp2 is available. What is new in it:`);
  for (const u of updates) say(`  ${u.commit.slice(0, 12)}  ${u.date}  ${u.subject}`);
  if (blocked === undefined) return;
  say(`\n${blocked}`);
  if (commands.length > 0) say(`Then run:\n\n${inTurnLines(commands, state.shell)}`);
}

/**
 * Shows what an update would bring, and asks. Returns the input of the verb,
 * which is the commit that was shown, or undefined when there is nothing to
 * do or the answer is no.
 */
async function confirmUpdate(yes: boolean, json: boolean): Promise<{ commit: string } | undefined> {
  if (json && !yes) throw new UsageError("--json does not ask. Pass --yes to update.");
  const state = await appShow.run({ ...config, root });
  if (!json) sayApp(state);
  if (state.target === undefined) {
    if (json) throw new Error(`there is no new version that is known of. "nntp2 app check" asks.`);
    return undefined;
  }
  if (state.blocked !== undefined) throw new Error(json ? state.blocked : "nothing was updated");
  if (!json) say(`\nAn update runs new code, which can read your key file. Your content is not touched.`);
  if (yes || (await agrees("Update?", "update"))) return { commit: state.target };
  say("Nothing was updated.");
  return undefined;
}

/** What each verb of someone who hosts guests takes, beside its own. */
const GUEST_OPTIONS = {
  bucket: { type: "string" },
  region: { type: "string" },
  "sign-in": { type: "string" },
  commands: { type: "boolean" },
  shell: { type: "string" },
} as const;
const GUEST_HOST = `<${GUEST_HOSTS.join(" | ")}>`;
/** Nothing of these at backblaze, where nntp2 has a key and a bucket of its own. */
const GUEST_USAGE =
  "[--bucket <b> --region <r>] [--sign-in aws-profile:<profile>] [--commands [--shell <sh | powershell>]]";

/**
 * The input of such a verb. Checks the rest first, and then asks for the key, unless there is a profile or nobody signs in.
 * At Backblaze only `guest code` asks for one: that of the guest.
 */
async function guestInput(
  verb: Verb,
  {
    "sign-in": signIn,
    ...given
  }: { readonly host: string; readonly "sign-in"?: string; readonly commands?: boolean; readonly confirm?: boolean },
  json: boolean,
): Promise<object> {
  const hasKept = given.host === "backblaze" && verb !== guestCode && verb !== bucketList;
  if (signIn !== undefined || given.commands === true || hasKept) {
    return { ...given, ...(signIn === undefined ? {} : { signIn }) };
  }
  check(verb, { ...given, keyId: "-", secret: "-" });
  if (process.stdin.isTTY)
    say(
      verb === guestCode
        ? "Give the key that you made for your guest. It goes in the code, and nntp2 does not keep it."
        : `Give a key of your account${verb === bucketList ? "" : " that may make and delete keys"}. It is used once, and not kept.`,
    );
  const [keyId, secret] = await secretLines(["Key id", "Secret"], json);
  return { ...given, keyId, secret };
}

function sayLines({ commands, memoryProblem }: GuestCommands): void {
  say(commands.join("\n"));
  // Apart from the lines, so that they can be sent to a file.
  if (memoryProblem !== undefined) console.error(clean(`\nwarning: ${memoryProblem}`));
}

function sayCode(made: GuestCode): void {
  const { folder, code, address, note } = made;
  say(`The folder is ${folder}, and people will read it at ${address}`);
  if (note !== undefined) say(note);
  sayMemoryProblem(made);
  say("This is the code. It is a secret, and is not shown again. Send it to your guest, and to nobody else:\n");
  say(code);
}

/** The three steps of `hosting create`, as the page has them. */
const HOSTING_STEPS = `1. Make a Backblaze account for this alone: https://www.backblaze.com/sign-up/cloud-storage
   Backblaze asks you to verify your email address, and to pay a small fee by card before it
   allows a public bucket. It credits the fee to your account.
2. Press "Generate New Master Application Key" under "Application Keys" there, and copy the two
   values: https://secure.backblaze.com/app_keys.htm
   Backblaze shows the key only this once.
3. Paste them here. nntp2 makes the bucket, and a key of its own that it keeps on this computer.
   It does not keep this one. A bucket that nntp2 made there before is used again, and is made
   public again if it is private.

This key can do anything in this Backblaze account. Use an account made only for this, and if
anything goes wrong, delete the account.

You pay for what your guests store and for what others fetch of it, and a guest can fill the
bucket. Set a daily cap in Backblaze's pages, under "Caps & Alerts": without one there is no
limit to what you can be charged.
`;

function sayHosting({ setUp, note }: Hosting): void {
  if (setUp !== undefined) {
    say(`Guests are hosted in the bucket ${setUp.bucket}, which people read at ${setUp.address}`);
    say(`nntp2 signs in to Backblaze with its key ${setUp.keyName}, which is in ${setUp.file}`);
  }
  if (note !== undefined) say(note);
}

function sayGuests(listed: Guests): void {
  const { who, bucket, guests } = listed;
  sayMemoryProblem(listed);
  say(`${bucket}, in ${who}:`);
  if (guests.length === 0) say("There are no guests.");
  for (const { folder, label, made, publicKeys, bytes } of guests) {
    const key = label === undefined ? "(the code has ended)" : `${label}${made === undefined ? "" : `, since ${made}`}`;
    say(`${folder}  ${key}${bytes === undefined ? "" : `, ${sizeText(bytes)}`}`);
    for (const publicKey of publicKeys) say(`  ${publicKey}`);
    if (publicKeys.length > 1) say("  More than one person publishes there. The code may have been passed on.");
  }
}

const REF = "<public key>/<contentid>[/<version>]";

/** What `repository init` and `repository move` take for a static host's target. */
const TARGET_OPTIONS = {
  directory: { type: "string" },
  endpoint: { type: "string" },
  region: { type: "string" },
  bucket: { type: "string" },
  prefix: { type: "string" },
  "sign-in": { type: "string" },
  "public-read": { type: "boolean" },
  host: { type: "string" },
  port: { type: "string" },
  user: { type: "string" },
  folder: { type: "string" },
  firebase: { type: "boolean" },
} as const;

/** The places that `repository init` and `repository move` take. */
const PLACE_USAGE =
  "<git-url> [--push <git-url>] | <files+https-url> --directory <path> | <files+https-url> --endpoint <url> " +
  "--region <r> --bucket <b> [--prefix <p>] [--sign-in <NAME>] [--public-read] | <files+https-url> --host <h> " +
  "[--port <n>] --user <u> --folder <path> | [<files+https-url>] --firebase [--sign-in <NAME>]";

/** The options of a target as a verb takes them. */
function targetInput<T extends { readonly "sign-in"?: string; readonly "public-read"?: boolean }>({
  "sign-in": signIn,
  "public-read": publicRead,
  ...given
}: T) {
  return {
    ...given,
    ...(signIn === undefined ? {} : { signIn }),
    ...(publicRead === undefined ? {} : { publicRead }),
  };
}

const COMMANDS: readonly Command[] = [
  command(identityCreate, {
    does: "create your key",
    print(status) {
      say(`Created ${status.keyFile}. Keep it safe: it is your identity, and nothing can recover it.`);
      say(`Your public key: ${status.publicKey}`);
      sayNext(status);
    },
  }),
  command(identityShow, { does: "show who you are, and the next step of setting up", print: sayStatus }),
  command(identitySet, {
    does: "change your handle or your bio, sign your profile and publish it",
    options: { handle: { type: "string" }, bio: { type: "string" }, yes: { type: "boolean" } },
    usage: "[--handle <h>] [--bio <text>] [--yes]",
    async read({ yes, ...change }, json) {
      check(identitySet, change);
      // Before the profile is read: one that git changed would not verify.
      await keepBytesOf(config.meDir, config.keyFile);
      const { stage } = await identityShow.run(config);
      const first = stage === "no-profile" || stage === "not-published";
      if (stage === "no-profile" && !json) {
        const change =
          'To be asked each time, run "nntp2 repository set --publish on-demand" once your profile is out.';
        for (const note of startsAtOnce(change)) say(`${note}\n`);
      }
      if (!first || (await confirmProfile(yes === true, json))) return change;
      say("Nothing was saved or published.");
      return undefined;
    },
    print(status) {
      // It is about to be published, so there is no next step to name.
      sayStatus({ ...status, stage: "ready" });
      say(`\n${SIGNED_PROFILE}`);
    },
  }),

  command(repositoryCreate, {
    does: "make your content repository on GitHub, or with --host codeberg.org on Codeberg, if it is not there, and clone it into me/",
    args: ["name"],
    options: { host: { type: "string" }, yes: { type: "boolean" } },
    usage: "<name> [--host github.com|codeberg.org] [--yes]",
    async asks({ question, existing }, given) {
      if (question === undefined || existing === undefined) return undefined;
      const agreed = { ...given, confirm: true, shown: existing.publicKey };
      if (given.yes === true) return agreed;
      // With no terminal, `failed` gives the question.
      if (!process.stdin.isTTY) return undefined;
      if (await agrees(question, "continue as this identity")) return agreed;
      const other = existing.keyHere === undefined ? "start a new identity" : `use the key ${existing.keyHere}`;
      say(`Nothing was changed. To ${other}, run "nntp2 repository create" with another name.`);
      return false;
    },
    print(status) {
      if (status.question !== undefined) return;
      say(
        status.created
          ? `Made ${status.location}, public and empty.`
          : `${status.host} has ${status.location} already, so nothing was made there.`,
      );
      sayCloned(status);
    },
    failed: ({ question }) =>
      question === undefined
        ? undefined
        : `nothing was changed. ${question} Pass --yes to do that, or give another name.`,
  }),
  command(repositoryInit, {
    does: "clone a content repository that you made yourself into me/, or set up a static host",
    last: "location",
    options: { push: { type: "string" }, ...TARGET_OPTIONS },
    usage: PLACE_USAGE,
    read: (given) => Promise.resolve(targetInput(given)),
    print: sayCloned,
  }),
  command(repositoryVerify, {
    does: "check every file in your tree and your connections' copies",
    print({ own, connections, strays }) {
      say(`you: ${count(own.items, "item")} verify`);
      for (const p of own.problems) say(`  ${p}`);
      const of = new Map(connections.map((c) => [c.view, c]));
      sayConnections(
        { connections: connections.map((c) => c.view), strays },
        (v) => (v.cloned ? `${count(of.get(v)!.items, "item")} verify` : "no copy"),
        (v) => of.get(v)!.problems.map((p) => `${p.path}: ${p.reason}`),
      );
      if (own.problems.length === 0 && connections.every((c) => c.problems.length === 0)) {
        say("\nEvery file verifies.");
      }
    },
    failed: ({ own, connections }) =>
      own.problems.length > 0 || connections.some((c) => c.problems.length > 0)
        ? "some files fail verification. A reader treats them as missing."
        : undefined,
  }),
  command(repositoryTest, {
    does: "test the place you publish to, and say what to do",
    print: ({ location, checks }) => sayChecks(`Testing ${location}:`, checks),
    failed: somethingWrong,
  }),
  command(repositoryChanges, {
    does: "list what is not published yet",
    print(state) {
      sayChanges(state);
      if (state.problems.length > 0) say(`This stops a publish:\n  ${state.problems.join("\n  ")}`);
    },
  }),
  command(repositoryUpgrade, {
    does: "sign your older files again in the newest format",
    print({ upgraded: { files, changes } }) {
      if (files === 0) {
        say("Your files are in the newest format already. Nothing was changed.");
        return;
      }
      say(`Signed ${count(files, "file")} again in the newest format. What changed in it:`);
      for (const what of changes) say(`  ${what}`);
      say("Once you publish, people who have not updated nntp2 cannot read them until they do.");
      sayWaits();
    },
    unchanged: ({ upgraded }) => upgraded.files === 0,
  }),
  command(repositoryPublish, {
    does: "verify, commit and push your content repository",
    options: { only: { type: "string" }, yes: { type: "boolean" } },
    usage: "[--only <profile | memory>] [--yes]",
    async read({ only, yes }, json) {
      if (only === undefined) return confirmPublish(yes === true, json);
      const input = { confirm: true, only };
      check(repositoryPublish, input);
      if (await (only === "memory" ? confirmMemory : confirmProfile)(yes === true, json)) return input;
      say("Nothing was published.");
      return undefined;
    },
    print: (state) => sayPublished("Pushed. It is published.", state, false),
  }),
  command(repositoryMove, {
    does: "move your content repository to another place, of any kind, or end the move",
    last: "location",
    options: {
      push: { type: "string" },
      ...TARGET_OPTIONS,
      name: { type: "string" },
      finish: { type: "boolean" },
      yes: { type: "boolean" },
    },
    usage: `${PLACE_USAGE} [--yes] | --name <github-repository> [--yes] | --finish [--yes]`,
    async read({ yes, ...request }, json) {
      const input = { ...targetInput(request), confirm: yes === true };
      check(repositoryMove, input);
      if (request.finish === true || yes === true) return input;
      if (json) throw new UsageError("--json does not ask. Pass --yes to move.");
      say(MOVE_NOTE);
      if (await agrees("Move?", "move")) return input;
      say("Nothing was changed.");
      return undefined;
    },
    async asks({ question }) {
      // With no terminal, `failed` gives the question.
      if (question === undefined || !process.stdin.isTTY) return undefined;
      if (await agrees(question, "stop publishing there")) return { finish: true, confirm: true };
      say("Nothing was changed.");
      return false;
    },
    signed: ({ finish }) => finish !== true,
    print({ location, moving, question, left }) {
      if (question !== undefined) return;
      if (moving === undefined) say(`What you publish goes to ${location} alone from now on. ${oldPlaceNote(left)}`);
      else {
        say(`You publish at ${location} now, and at ${moving.from} too until you end the move.`);
        say('"nntp2 identity show" says who still reads you there.');
      }
    },
    failed: ({ question }) =>
      question === undefined ? undefined : `nothing was changed. ${question} Pass --yes to do that.`,
  }),
  command(repositoryConnect, {
    does: "make a bucket in an account you have, let anyone read it, and publish there. It asks for the key or the token",
    args: ["host"],
    options: {
      region: { type: "string" },
      "sign-in": { type: "string" },
      handle: { type: "string" },
      "make-public": { type: "boolean" },
      yes: { type: "boolean" },
    },
    usage: `<${CONNECT_HOSTS.join(" | ")}> --region <r> [--sign-in <NAME | aws-profile:<profile>>] [--handle <h>] [--make-public] [--yes]`,
    async read({ host, "sign-in": signIn, "make-public": makePublic, yes, ...more }, json) {
      const about = isConnectHost(host) ? ABOUT_HOST[host] : undefined;
      // `--yes` is for the move alone, which is asked before anyone has read the question of Amazon.
      const input = { host, ...more, confirm: makePublic === true };
      const isToken = about?.signsInWith === "token";
      const none = isToken ? { token: "-" } : { keyId: "-", secret: "-" };
      check(repositoryConnect, { ...input, ...(signIn === undefined ? none : { signIn }) });
      if ((await identityShow.run(config)).stage !== "no-repo" && yes !== true) {
        if (json) throw new UsageError("--json does not ask. Pass --yes to move.");
        say(MOVE_NOTE);
        if (!(await agrees("Move?", "move"))) {
          say("Nothing was changed.");
          return undefined;
        }
      }
      if (signIn !== undefined) return { ...input, signIn };
      if (process.stdin.isTTY) say(`${about!.allow}\n${about!.page}`);
      if (isToken) return { ...input, token: (await secretLines([`Token for ${about.name}`], json))[0] };
      const [keyId, secret] = await secretLines(["Key id", "Secret"], json);
      return { ...input, keyId, secret };
    },
    async asks({ question, signIn }, { host, region, handle }) {
      // With no terminal, `failed` gives the question.
      if (question === undefined || !process.stdin.isTTY) return undefined;
      const again = { host, region, signIn, confirm: true, ...(handle === undefined ? {} : { handle }) };
      if (await agrees(question, "make a public bucket")) return again;
      say("Nothing was made or changed there.");
      return false;
    },
    signed: (_, { moving, question }) => moving !== undefined && question === undefined,
    print(status) {
      if (status.question !== undefined) return;
      const { checks, unused, moving } = status;
      sayChecks(`Connected ${status.location}:`, checks);
      if (unused !== undefined) {
        say(unusedNote(unused));
      }
      if (moving === undefined) sayNext(status);
      else say(`You publish there now, and at ${moving.from} too until you end the move.`);
    },
    failed: ({ question, signIn }) =>
      question === undefined
        ? undefined
        : `nothing was made there. ${question} Pass --make-public and --sign-in ${signIn} to do that.`,
  }),
  command(repositoryJoin, {
    does: "publish in a place that someone shares, with the code they gave you. It asks for the code, and does not show it",
    options: { yes: { type: "boolean" } },
    usage: "[--yes]",
    async read({ yes }, json) {
      const [code] = await secretLines(["Code"], json);
      check(repositoryJoin, { code });
      const { stage, location, moving } = await identityShow.run(config);
      const { address } = readPlaceCode(code!);
      // A new code for a place they have is no move.
      const isNew = ![location, moving?.from].some((one) => one !== undefined && sameAddress(one, address));
      if (stage === "no-repo" || !isNew || yes === true) return { code };
      if (json) throw new UsageError("--json does not ask. Pass --yes to move.");
      say(MOVE_NOTE);
      if (await agrees("Move?", "move")) return { code };
      say("Nothing was changed.");
      return undefined;
    },
    signed: (_, { moving, renewed }) => moving !== undefined && renewed !== true,
    print(status) {
      const { checks, by, moving, renewed } = status;
      sayChecks("Joined:", checks);
      if (renewed === true) say("Only the key changed. Publish again if a publish failed.");
      else if (moving === undefined) sayNext(status);
      else say(`You publish there now, and at ${moving.from} too until you end the move.`);
      if (by === undefined || renewed === true) return;
      const address = addressWord(lineField(by, "location"), shellHere());
      say(`To follow ${sharerOf(by) ?? "whoever shares it"} too, once your profile is published:`);
      say(`nntp2 connection create ${address} --key ${lineField(by, "key")}`);
    },
  }),
  command(guestCreate, {
    does: "let someone publish in a folder of your bucket, and get the code to send them. At aws it asks for a key of your account, and keeps none",
    args: ["host", "label"],
    options: { ...GUEST_OPTIONS, folder: { type: "string" }, boundary: { type: "string" } },
    usage: `${GUEST_HOST} <label> ${GUEST_USAGE} [--folder <folder>] [--boundary <arn>]`,
    read: (given, json) => guestInput(guestCreate, given, json),
    print(result, { host, bucket, region }) {
      if ("code" in result) return sayCode(result);
      sayLines(result);
      const place = `${bucket === undefined ? "" : ` --bucket ${bucket}`}${region === undefined ? "" : ` --region ${region}`}`;
      // Apart from the lines, so that they can be sent to a file.
      if (host === "backblaze") {
        console.error('\nThese are for "Add a New Application Key", at https://secure.backblaze.com/app_keys.htm');
      }
      console.error(clean(`\nThen make the code: nntp2 guest code ${host} ${result.folder}${place}`));
    },
  }),
  command(guestList, {
    does: "list who may publish in your bucket, and who has files there",
    args: ["host"],
    options: { ...GUEST_OPTIONS, sizes: { type: "boolean" } },
    usage: `${GUEST_HOST} ${GUEST_USAGE} [--sizes]`,
    read: (given, json) => guestInput(guestList, given, json),
    print: (result) => ("commands" in result ? sayLines(result) : sayGuests(result)),
  }),
  command(guestStop, {
    does: "end a code. The files stay, and people go on reading them",
    args: ["host", "folder"],
    options: GUEST_OPTIONS,
    usage: `${GUEST_HOST} <folder> ${GUEST_USAGE}`,
    read: (given, json) => guestInput(guestStop, given, json),
    print(result, { folder }) {
      if ("commands" in result) return sayLines(result);
      say(`The code for ${folder} has ended. The files stay until you run "nntp2 guest remove".`);
      sayGuests(result);
    },
  }),
  command(guestRemove, {
    does: "delete what a guest whose code has ended left in your bucket, or the files of one public key there",
    args: ["host", "folder"],
    options: { ...GUEST_OPTIONS, key: { type: "string" }, yes: { type: "boolean" } },
    usage: `${GUEST_HOST} <folder> ${GUEST_USAGE} [--key <public key>] [--yes]`,
    read: ({ yes, ...given }, json) => guestInput(guestRemove, { ...given, confirm: yes === true }, json),
    async asks(result, _, input) {
      // With no terminal, `failed` gives the question.
      if (!("question" in result) || !process.stdin.isTTY) return undefined;
      if (await agrees(result.question, "delete them")) return { ...input, confirm: true };
      say("Nothing was deleted.");
      return false;
    },
    print(result) {
      if ("question" in result) return;
      if ("commands" in result) return sayLines(result);
      say("Deleted.");
      sayGuests(result);
    },
    failed: (result) =>
      "question" in result ? `nothing was deleted. ${result.question} Pass --yes to do that.` : undefined,
  }),
  command(guestCode, {
    does: "make the code from a key that you made for a folder yourself. It asks for the key, and keeps none",
    args: ["host", "folder"],
    options: { bucket: { type: "string" }, region: { type: "string" } },
    usage: `${GUEST_HOST} <folder> [--bucket <b> --region <r>]`,
    read: (given, json) => guestInput(guestCode, given, json),
    print: sayCode,
  }),
  command(bucketList, {
    does: "list the buckets in your account at Amazon, where you could host guests. It asks for a key of your account, and keeps none",
    args: ["host"],
    options: { "sign-in": { type: "string" } },
    usage: "aws [--sign-in aws-profile:<profile>]",
    read: (given, json) => guestInput(bucketList, given, json),
    print({ who, buckets }) {
      say(`In ${who}:`);
      if (buckets === undefined) say("That sign-in may not list the buckets. Look in the pages of the host.");
      else if (buckets.length === 0) say("There are no buckets.");
      for (const { bucket, region } of buckets ?? []) say(`${bucket}${region === undefined ? "" : `  ${region}`}`);
    },
  }),
  command(hostingCreate, {
    does: "set up hosting for guests at Backblaze: makes the bucket, and a key that nntp2 keeps. It asks for your master application key, and does not keep that",
    args: ["host"],
    usage: "backblaze",
    async read(given, json) {
      check(hostingCreate, { ...given, keyId: "-", secret: "-" });
      if (process.stdin.isTTY) say(HOSTING_STEPS);
      const [keyId, secret] = await secretLines(["keyID", "applicationKey"], json);
      return { ...given, keyId, secret };
    },
    print(result) {
      say("Hosting at Backblaze is set up.");
      sayHosting(result);
      say("Now make a code for a guest: nntp2 guest create backblaze <label>");
    },
  }),
  command(hostingShow, {
    does: "say what is set up at Backblaze to host guests, from what is on this computer",
    args: ["host"],
    usage: "backblaze",
    print(result) {
      if (result.setUp === undefined) say("Hosting at Backblaze is not set up on this computer.");
      sayHosting(result);
    },
  }),
  command(hostingRemove, {
    does: "delete the key that nntp2 keeps for Backblaze, there and here. Your bucket and your guests stay",
    args: ["host"],
    options: { yes: { type: "boolean" } },
    usage: "backblaze [--yes]",
    read: ({ yes, ...given }) => Promise.resolve({ ...given, confirm: yes === true }),
    async asks(result, _, input) {
      // With no terminal, `failed` gives the question.
      if (!("question" in result) || !process.stdin.isTTY) return undefined;
      if (await agrees(result.question, "take it away here")) return { ...input, confirm: true };
      say("Nothing was changed.");
      return false;
    },
    print: (result) => ("question" in result ? undefined : sayHosting(result)),
    failed: (result) => ("question" in result ? `${result.question} Pass --yes to do that.` : undefined),
  }),
  command(repositoryDiscard, {
    does: "put your content back to what you last published",
    options: { yes: { type: "boolean" } },
    usage: "[--yes]",
    read: ({ yes }, json) => confirmDiscard(yes === true, json),
    print(state) {
      say(state.discards.length === 0 ? "Discarded. Everything you have is published." : "Discarded.");
      sayChosenElsewhere(state);
    },
  }),
  command(repositorySet, {
    does: "choose when what you write is published: when you run repository publish, or at once; or the most bytes of an image in a private post, over which it is made smaller",
    options: { publish: { type: "string" }, "private-image-bytes": { type: "string" }, yes: { type: "boolean" } },
    usage: "[--publish <at-once | on-demand>] [--private-image-bytes <n>] [--yes]",
    async read({ publish, "private-image-bytes": bytes, yes }, json) {
      // The verb says what is wrong with one that is no number.
      const limit = bytes === undefined ? {} : { privateImageBytes: /^\d+$/.test(bytes) ? Number(bytes) : bytes };
      if (publish !== "at-once") return { ...(publish === undefined ? {} : { publish }), ...limit };
      // Before anything is asked.
      repositorySet.input({ publish: "on-demand", ...limit });
      const agreed = await confirmAtOnce(yes === true, json);
      return agreed === undefined ? undefined : { ...agreed, ...limit };
    },
    print({ publishes, privateImageBytes }, { publish, "private-image-bytes": bytes }) {
      if (publish !== undefined) {
        say(publishes === "at-once" ? "Everything you do is published at once from now on." : NOT_PUBLISHED);
      }
      if (bytes !== undefined) {
        say(`An image in a private post can be up to ${privateImageBytes} bytes. A larger one is made smaller.`);
      }
    },
    memoryNext: ({ publish }) => publish === "on-demand",
  }),

  command(signInSet, {
    does: "keep the token for a git host, or the key for a bucket, in .env. It asks for it, and does not show it. For Firebase Hosting, keep the path of the key file",
    last: "host",
    options: { bucket: { type: "boolean" }, "key-file": { type: "string" } },
    usage: "<host> | --bucket [<name>] | --key-file <path> [<name>]",
    async read({ host, bucket, "key-file": keyFile }, json) {
      if (bucket === true && keyFile !== undefined) throw new UsageError("give one of --bucket and --key-file");
      // A path is no secret. It starts in the directory where the command was run.
      if (keyFile !== undefined) return { firebase: host ?? "FIREBASE", keyFile: keyFile && path.resolve(keyFile) };
      if (bucket === true) {
        const of = host === undefined ? {} : { name: host };
        check(signInSet, { ...of, keyId: "-", secret: "-" });
        const [keyId, secret] = await secretLines(["Key id", "Secret"], json);
        return { ...of, keyId, secret };
      }
      if (host === undefined) throw new UsageError("give the host, such as codeberg.org, or --bucket or --key-file");
      check(signInSet, { host, token: "-" });
      const [token] = await secretLines([`Token for ${host}`], json);
      return { host, token };
    },
    print(_, { host, bucket, "key-file": keyFile }) {
      if (keyFile !== undefined) say("That is a key file. Its path is in .env now. Leave the file where it is.");
      else say(bucket === true ? `Kept the key ${host ?? "S3"} in .env.` : `Kept the token for ${host} in .env.`);
      say("If the app is running, start it again.");
    },
  }),
  command(signInFind, {
    does: "list the profiles that Amazon's command-line tool has on this computer, by name alone",
    print({ found }) {
      if (found.length === 0) say("There are none.");
      for (const { signIn, problem } of found) {
        say(problem === undefined ? signIn : `${signIn}  cannot be used for your own place: ${problem}`);
      }
    },
  }),
  command(signInList, {
    does: "list the tokens and keys that nntp2 has, by name alone",
    print({ signIns, problem }) {
      if (signIns.length === 0) say("There are none.");
      for (const s of signIns) {
        const lines = s.lines.join(" and ");
        const from = s.from === ".env" ? `in .env, as ${lines}` : `set in the environment, as ${lines}`;
        if ("host" in s) say(`the token for ${s.host}: ${from}`);
        else if ("firebase" in s) say(`the key file ${s.firebase} for Firebase Hosting: ${from}`);
        else say(`the key ${s.name}: ${from}`);
      }
      if (problem !== undefined) say(`warning: ${problem}`);
    },
  }),

  command(connectionList, { does: "list your connections and their copies", print: sayYourConnections }),
  command(connectionFind, {
    does: "look for someone on GitHub, or read whose profile is at an address",
    args: ["who"],
    usage: "<GitHub username or address>",
    print({ account, found }) {
      if (found.length === 0) say(`${account} has no repository on GitHub whose name ends in -nntp2.`);
      for (const f of found) {
        say(f.location);
        if (f.publicKey !== undefined) say(`  public key: ${f.publicKey}\n  handle:     ${f.handle ?? "(none)"}`);
        if (f.problem !== undefined) say(`  cannot be added: ${f.problem}`);
      }
      if (found.some((f) => f.problem === undefined)) say(`Add one with "nntp2 connection create <location>".`);
    },
  }),
  command(connectionShow, {
    does: "say what is known about one connection, from what is on disk",
    args: ["name"],
    usage: "<name or public key>",
    print: sayConnection,
  }),
  command(connectionCreate, {
    does: "add a pull connection, copy their repository and publish your profile",
    args: ["location"],
    options: { alias: { type: "string" }, key: { type: "string" }, trust: { type: "string" } },
    usage: "<location> [--alias <a>] [--key <public key>] [--trust <1-5>]",
    read: ({ trust, ...request }) =>
      Promise.resolve({ ...request, ...(trust === undefined ? {} : { trust: trustArg(trust) }) }),
    print(listed) {
      const { connection: c, dir } = listed.connections.at(-1)!;
      say(`Connected to ${c.alias ?? c.handle ?? c.publicKey.slice(0, 16)}.`);
      say(`public key: ${c.publicKey}`);
      say(`handle:     ${c.handle ?? "(none)"}`);
      say(`copy:       ${config.connectionsDir}/${dir}`);
      const trust = trustOf(c);
      if (trust !== undefined) say(`trust:      ${trust}, ${TO_CHOOSE[trust]}`);
      sayMemoryProblem(listed);
      say(`\n${CONNECT_NOTES}`);
    },
  }),
  command(connectionEdit, {
    does: "say how well you know a connection, and publish your profile",
    args: ["name"],
    options: { trust: { type: "string" } },
    usage: "<name or public key> --trust <1-5, or none>",
    read: ({ trust, ...request }) =>
      Promise.resolve({ ...request, ...(trust === undefined ? {} : { trust: trustArg(trust) }) }),
    print({ connections }, { name }) {
      const v = connections.find((c) => c.connection.publicKey === name || c.dir.toLowerCase() === name.toLowerCase());
      const trust = v && trustOf(v.connection);
      if (v === undefined) return;
      say(trust === undefined ? `You say nothing about how well you know ${v.dir}.` : `${v.dir}: ${TO_CHOOSE[trust]}.`);
      say(TRUST_PUBLIC);
    },
  }),
  command(connectionRemove, {
    does: "remove a connection and its copy, and publish your profile",
    args: ["name"],
    usage: "<name or public key>",
    print(left) {
      const { name, copyRemoved, copyProblem } = left.removed;
      if (copyRemoved) say(`Removed ${name} from your profile and deleted its copy.`);
      else if (copyProblem === undefined) say(`Removed ${name} from your profile.`);
      else {
        say(
          `Removed ${name} from your profile. Its copy could not be deleted, and now shows as a stray: ${copyProblem}`,
        );
      }
      sayMemoryProblem(left);
      say(DISCONNECTED);
    },
  }),
  command(connectionPull, {
    does: "fetch every connection, resetting each copy to theirs",
    print(listed) {
      sayYourConnections(listed);
      sayMemoryProblem(listed);
      sayMoved(listed.connections.filter((v) => v.moved !== undefined).map((v) => v.dir));
    },
  }),
  command(connectionMove, {
    does: "read a connection at their new address, and publish your profile",
    args: ["name"],
    last: "location",
    options: { yes: { type: "boolean" } },
    usage: "<name or public key> [<address>] [--yes]",
    read: ({ yes, ...request }) => Promise.resolve({ ...request, confirm: yes === true }),
    async asks({ question }, { name, location }) {
      // With no terminal, `failed` gives the question.
      if (question === undefined || !process.stdin.isTTY) return undefined;
      if (await agrees(question, "read them there")) return { name, location, confirm: true };
      say("Nothing was changed.");
      return false;
    },
    print({ changed }) {
      if (changed === undefined) return;
      say(`You read ${changed.name} at ${changed.to} from now on, and not at ${changed.from}.`);
      say(CONNECTION_PUBLIC);
    },
    failed: ({ question }) =>
      question === undefined ? undefined : `nothing was changed. ${question} Pass --yes to do that.`,
  }),
  command(connectionTroubleshoot, {
    does: "test what fetching a connection needs, and say what to do",
    args: ["who"],
    usage: "<name, public key or address>",
    print: ({ location, checks }) => sayChecks(`Reading ${location}:`, checks),
    failed: somethingWrong,
  }),

  command(feedShow, {
    does: "show what you and your connections wrote, or with --photos their photos, or only what has a tag",
    options: { tag: { type: "string" }, photos: { type: "boolean" } },
    usage: "[--photos] [--tag <tag>]",
    // The photos are in the feed either way: the option chooses what is printed.
    read: ({ tag }) => Promise.resolve(tag === undefined ? {} : { tag }),
    print({ threads, photos, offers, events, ghosts, moved = [], messages = 0 }, { tag, photos: onlyPhotos }) {
      if (onlyPhotos === true) {
        if (photos.length === 0 && tag !== undefined) say("No photo you read has this tag.");
        else if (photos.length === 0) say(`No photos here yet. Post one with "nntp2 photo create".`);
        else say(photos.map((photo) => photoLines(photo, widthOf()).join("\n")).join("\n\n"));
        sayMoved(moved);
        return;
      }
      if (threads.length === 0 && tag !== undefined) {
        // They have commands of their own, which print them.
        const apart = messages > 0 || [photos, offers, events].some((all) => all.length > 0);
        say(
          apart
            ? "No post or reply you read has this tag, but a photo, an offer, an event or a message does."
            : "Nothing you read has this tag.",
        );
      } else if (threads.length === 0) say(`Nothing here yet. Write something with "nntp2 post create".`);
      else {
        const waiting = waitingLines(threads);
        if (waiting.length > 0) say(`${waiting.join("\n")}\n`);
        say(threads.map((t) => threadLines(t, widthOf(), ghosts).join("\n")).join("\n\n"));
      }
      sayMoved(moved);
    },
  }),
  command(feedSearch, {
    does: "find what you and your connections wrote by its words, the latest first",
    args: ["words"],
    joined: true,
    options: {
      kind: { type: "string" },
      by: { type: "string" },
      tag: { type: "string" },
      public: { type: "boolean" },
      limit: { type: "string" },
    },
    usage: "<words>... [--kind <kind>] [--by <name or public key>] [--tag <tag>] [--public] [--limit <n>]",
    print: sayFound,
  }),

  command(tagList, {
    does: "list the tags in what you read, your messages too, those that the most people use first",
    print({ tags }) {
      if (tags.length === 0) say("Nothing you read has a tag.");
      else say(tags.map((used) => `#${used.tag}  ${tagUse(used)}`).join("\n"));
    },
  }),
  command(ghostList, {
    does: "list the people a connection answers or follows, and you do not",
    args: ["connection"],
    usage: "<name or public key>",
    print: sayGhosts,
  }),
  command(ghostPreview, {
    does: "copy the repository of someone you do not follow, and show their posts",
    args: ["key"],
    usage: "<public key>",
    print({ location, posts }) {
      say(`Read from ${location}:`);
      if (posts.length === 0) say("They have no public posts.");
      for (const item of posts) say(`\n${threadLines({ item, replies: [], reactions: [] }, widthOf()).join("\n")}`);
    },
  }),
  command(ghostCheck, {
    does: "look for replies to a connection's post from people its author follows, and you do not",
    args: ["ref"],
    usage: "<ref>",
    print({ threads, offers, events, ghosts, checks = {} }, { ref }) {
      const id = ref.split("/", 2).join("/");
      const thread = [...threads, ...offers, ...events].find((t) => t.item?.key.startsWith(`${id}/`));
      if (thread !== undefined) say(`${threadLines({ reactions: [], ...thread }, widthOf(), ghosts).join("\n")}\n`);
      const { of = 0, failed = 0, replies = 0 } = checks[id] ?? {};
      say(
        of === 0
          ? "Its author follows nobody whom you do not."
          : `People you do not follow, read: ${of - failed} of ${of}.`,
      );
      say(`Replies from them: ${replies}.`);
    },
  }),

  command(ghostFind, {
    does: "read a missing post or reply by someone you do not follow, which stands in a thread, and each missing one above it",
    args: ["ref"],
    usage: "<ref>",
    print({ threads, offers, events, ghosts }, { ref }) {
      const id = ref.split("/", 2).join("/");
      const thread = [...threads, ...offers, ...events].map((t) => ({ reactions: [], ...t })).find((t) => holds(t, id));
      if (thread !== undefined) say(threadLines(thread, widthOf(), ghosts).join("\n"));
    },
  }),

  command(groupList, { does: "show your messages, by the people they are between", print: sayGroups }),
  command(groupPull, {
    does: "read the people in your groups and invited to your private events whom you do not follow; run connection pull first",
    print: sayGroups,
  }),
  command(groupSet, {
    does: "change the title of the group with exactly these people, with a message that everyone in it gets",
    options: { ...WITH, title: { type: "string" } },
    usage: "--with <who>... --title <title>",
    read({ with: who, title }, json) {
      if (!json) say(`${PRIVATE_WARNING}\n`);
      return Promise.resolve({ with: who, title });
    },
    print: saySigned,
  }),
  command(groupStop, {
    does: "stop reading the group with exactly these people",
    options: WITH,
    usage: "--with <who>...",
    print(result) {
      sayMemoryProblem(result);
      say(STOP_NOTE);
    },
  }),
  command(groupResume, {
    does: "read a group again that you stopped reading",
    options: WITH,
    usage: "--with <who>...",
    print(result) {
      sayMemoryProblem(result);
      say(`You read it again. "nntp2 group pull" brings what you missed.`);
    },
  }),
  command(memoryShow, {
    does: "show what nntp2 remembers about you, which only you can open",
    print: sayMemory,
  }),
  command(memorySet, {
    does: "change one part of what nntp2 remembers about you",
    args: ["part", "value"],
    options: { yes: { type: "boolean" } },
    usage: "<part> <json> [--yes]",
    read: ({ part, value, yes }) => Promise.resolve({ part, value: jsonOf(value), confirm: yes === true }),
    async asks({ question }, { part, value }) {
      // With no terminal, `failed` gives the question.
      if (question === undefined || !process.stdin.isTTY) return undefined;
      if (await agrees(question, "replace it")) return { part, value: jsonOf(value), confirm: true };
      say("Nothing was changed.");
      return false;
    },
    print(result) {
      if (result.question === undefined) sayMemory(result);
    },
    failed: ({ question }) =>
      question === undefined ? undefined : `nothing was changed. ${question} Pass --yes to do that.`,
  }),
  command(messageCreate, {
    does: "sign a message to exactly these people; the text is read from stdin without -m",
    options: { ...WITH, ...MESSAGE },
    usage: "--with <who>... [-m <text>]",
    read({ with: who, message }, json) {
      // Before anything is typed or signed. With --json, what is printed is for a program.
      if (!json) say(`${PRIVATE_WARNING}\n`);
      return withText(messageCreate, { with: who }, message);
    },
    print(sent) {
      saySigned(sent);
      const group = sent.groups.find((g) => g.id === sent.group);
      if (sent.started && group !== undefined) say(startsGroup(group));
    },
  }),

  command(postCreate, {
    does: "sign a new post; --to or --private makes it private; the text is read from stdin without -m",
    options: {
      title: { type: "string" },
      ...MESSAGE,
      image: { type: "string", multiple: true },
      alt: { type: "string", multiple: true },
      to: { type: "string", multiple: true },
      private: { type: "boolean" },
    },
    usage: "[--title <t>] [-m <text>] [--image <file> --alt <description>]... [--to <connection>]... [--private]",
    async read({ message, image = [], alt = [], title, to = [], private: onlyMe }, json) {
      if (image.length !== alt.length) {
        throw new UsageError("give --alt once for each --image, in the same order, to say what the image shows");
      }
      const images = await Promise.all(
        image.map(async (file, i) => ({ data: (await fs.readFile(file)).toString("base64"), alt: alt[i] })),
      );
      const isPrivate = onlyMe === true || to.length > 0;
      // Before anything is typed or signed. With --json, what is printed is for a program.
      if (isPrivate && !json) say(`${PRIVATE_WARNING} ${PRIVATE_IMAGES_NOTE}\n`);
      return withText(postCreate, { title, images, to, private: isPrivate }, message);
    },
    print: saySigned,
  }),
  command(photoCreate, {
    does: "sign a photo: one square picture of at most 1080 pixels on a side, with a caption",
    args: [],
    options: { image: { type: "string" }, alt: { type: "string" }, ...MESSAGE },
    usage: "--image <file> [--alt <description>] [-m <caption>]",
    async read({ image, alt, message }) {
      if (image === undefined) throw new UsageError("give the picture with --image <file>");
      return { image: { data: (await fs.readFile(image)).toString("base64"), alt: alt ?? "" }, caption: message ?? "" };
    },
    print: saySigned,
  }),
  command(offerCreate, {
    does: "sign an offer: a thing to give away or to lend, help, or something to teach",
    args: ["kind"],
    options: {
      title: { type: "string" },
      ...MESSAGE,
      image: { type: "string", multiple: true },
      alt: { type: "string", multiple: true },
      until: { type: "string" },
    },
    usage:
      "<give | lend | help | teach> --title <t> [-m <text>] [--image <file> --alt <description>]... [--until <time>]",
    async read({ kind, title, message, image = [], alt = [], until }) {
      if (image.length !== alt.length) {
        throw new UsageError("give --alt once for each --image, in the same order, to say what the image shows");
      }
      const images = await Promise.all(
        image.map(async (file, i) => ({ data: (await fs.readFile(file)).toString("base64"), alt: alt[i] })),
      );
      return { kind, title, text: message ?? "", images, until };
    },
    print: saySigned,
  }),
  command(offerEdit, {
    does: "say whether an offer of yours is available, or change its last day; none takes the last day off",
    args: ["ref"],
    options: { available: { type: "string" }, until: { type: "string" } },
    usage: "<content> [--available <yes | no>] [--until <time | none>]",
    print({ key }) {
      say(key);
      say(edited(Number(key.split("/")[2])));
      sayWaits();
    },
  }),
  command(offerList, {
    does: "list the offers you can see, or those of one kind or under one tag; --ended adds those that have ended",
    options: { kind: { type: "string" }, tag: { type: "string" }, ended: { type: "boolean" } },
    usage: "[--kind <kind>] [--tag <tag>] [--ended]",
    read: ({ kind, tag, ended }) => Promise.resolve({ kind, tag, ended: ended === true }),
    print({ offers }, { tag }) {
      if (offers.length === 0) say(`No offers here. Write one with "nntp2 offer create".`);
      else say(offers.map((offer) => offerLines(offer, widthOf(), tag).join("\n")).join("\n\n"));
    },
  }),
  command(eventCreate, {
    does: "sign an event: something that happens at a time, and that people say they are coming to; --offer attaches it to an offer of yours to teach, and --with makes it private, for those people",
    options: {
      ...WITH,
      title: { type: "string" },
      offer: { type: "string" },
      when: { type: "string" },
      ends: { type: "string" },
      ...MESSAGE,
      image: { type: "string", multiple: true },
      alt: { type: "string", multiple: true },
    },
    usage:
      "(--title <t> | --offer <content> [--title <t>]) --when <time> [--ends <time>] [--with <who>]... [-m <text>] [--image <file> --alt <description>]...",
    async read({ title, offer, when, ends, with: who, message, image = [], alt = [] }, json) {
      if (image.length !== alt.length) {
        throw new UsageError("give --alt once for each --image, in the same order, to say what the image shows");
      }
      const images = await Promise.all(
        image.map(async (file, i) => ({ data: (await fs.readFile(file)).toString("base64"), alt: alt[i] })),
      );
      // Before anything is signed. With --json, what is printed is for a program.
      if (who !== undefined && !json) say(`${PRIVATE_WARNING} ${PRIVATE_IMAGES_NOTE}\n${EVENT_PEOPLE_NOTE}\n`);
      return { title, offer, when, ends, text: message ?? "", images, ...(who === undefined ? {} : { with: who }) };
    },
    print: saySigned,
  }),
  command(eventCancel, {
    does: "call off an event of yours; it stays in the list as cancelled, and this cannot be taken back",
    args: ["ref"],
    usage: "<content>",
    print({ key }) {
      say(key);
      say(edited(Number(key.split("/")[2])));
      sayWaits();
    },
  }),
  command(eventList, {
    does: "list the events you can see, the soonest first, or those under one tag; --past adds those that are past",
    options: { tag: { type: "string" }, past: { type: "boolean" } },
    usage: "[--tag <tag>] [--past]",
    read: ({ tag, past }) => Promise.resolve({ tag, past: past === true }),
    print({ events }, { tag }) {
      if (events.length === 0) say(`No events here. Write one with "nntp2 event create".`);
      else say(events.map((event) => eventLines(event, widthOf(), tag).join("\n")).join("\n\n"));
    },
  }),
  command(answerCreate, {
    does: "say whether you come to an event, or that you are interested in an offer of help or of teaching, for everyone who reads you to see, or everyone invited to a private event",
    args: ["ref", "word"],
    usage: "<ref> <interested | yes | no | maybe>",
    print: saySigned,
  }),
  command(answerRemove, {
    does: "take back your answer to an event or an offer",
    args: ["ref"],
    usage: "<ref>",
    print({ removed, sent }) {
      if (removed === 0) {
        say("You have no answer to that. Nothing was removed.");
        return;
      }
      sayRemoved(sent);
    },
    unchanged: ({ removed }) => removed === 0,
  }),
  command(replyCreate, {
    does: `sign a reply to ${REF}`,
    args: ["ref"],
    options: MESSAGE,
    usage: "<ref> [-m <text>]",
    read: ({ ref, message }) => withText(replyCreate, { ref }, message),
    print: saySigned,
  }),
  command(reactionCreate, {
    does: "add a reaction",
    args: ["ref", "emoji"],
    usage: "<ref> <emoji>",
    print({ key, notes = [] }, { emoji }) {
      if (key === undefined) say(`You already have ${emoji} on that. Nothing was written.`);
      else saySigned({ key, notes });
    },
    unchanged: ({ key }) => key === undefined,
  }),
  command(reactionRemove, {
    does: "take back a reaction of yours",
    args: ["ref", "emoji"],
    usage: "<ref> <emoji>",
    print({ removed, sent }, { emoji }) {
      if (removed === 0) {
        say(`You have no ${emoji} on that. Nothing was removed.`);
        return;
      }
      sayRemoved(sent);
    },
    unchanged: ({ removed }) => removed === 0,
  }),
  command(acknowledgementCreate, {
    does: `tell the author of ${REF} that you read that version, or confirm an acknowledgement of yours`,
    args: ["ref"],
    usage: "<ref>",
    read(given, json) {
      // Before anything is signed. With --json, what is printed is for a program.
      if (!json) say(`${acknowledgeWarning()}\n`);
      return Promise.resolve(given);
    },
    print({ key, notes = [] }) {
      if (key === undefined) say("You already acknowledged or confirmed that version. Nothing was written.");
      else saySigned({ key, notes });
    },
    unchanged: ({ key }) => key === undefined,
  }),
  command(acknowledgementRemove, {
    does: "take back your acknowledgement or your confirmation",
    args: ["ref"],
    usage: "<ref>",
    print({ removed, sent, confirmed }) {
      if (removed === 0) {
        say("You have not acknowledged or confirmed that. Nothing was removed.");
        return;
      }
      sayRemoved(sent);
      if (confirmed) say(CONFIRMED_COPY);
    },
    unchanged: ({ removed }) => removed === 0,
  }),

  command(trustmarkCreate, {
    does: `say that you believe what ${REF} says, in that version`,
    args: ["ref"],
    usage: "<ref>",
    read(given, json) {
      // Before anything is signed. With --json, what is printed is for a program.
      if (!json) say(`${TRUSTMARK_NOTE}\n`);
      return Promise.resolve(given);
    },
    print({ key, notes = [] }) {
      if (key === undefined) say("You already marked that text as trustworthy. Nothing was written.");
      else saySigned({ key, notes });
    },
    unchanged: ({ key }) => key === undefined,
  }),
  command(trustmarkRemove, {
    does: "take back your mark, whichever version it is for",
    args: ["ref"],
    usage: "<ref>",
    print({ removed, sent }) {
      if (removed === 0) {
        say("You have not marked that as trustworthy. Nothing was removed.");
        return;
      }
      say(`Marks removed: ${removed}.`);
      sayRemoved(sent);
    },
    unchanged: ({ removed }) => removed === 0,
  }),

  command(motionCreate, {
    does: "start a vote among connections who follow you; the text is read from stdin without -m",
    options: {
      title: { type: "string" },
      option: { type: "string", multiple: true },
      voter: { type: "string", multiple: true },
      closes: { type: "string" },
      quorum: { type: "string" },
      pass: { type: "string" },
      required: { type: "string", multiple: true },
      private: { type: "boolean" },
      "not-voting": { type: "boolean" },
      ...MESSAGE,
    },
    usage:
      "--title <t> --option <o>... --voter <who>... --closes <time> [--quorum <n>] [--pass <n>] [--required <who>...] " +
      "[--private] [--not-voting] [-m <text>]",
    read(given, json) {
      const { title, option = [], voter = [], closes, required = [], message } = given;
      const whole = (name: "quorum" | "pass") => {
        const value = given[name];
        if (value === undefined) return undefined;
        if (!/^[0-9]+$/.test(value)) throw new UsageError(`--${name} is a whole number`);
        return Number(value);
      };
      const rest = {
        title,
        options: option,
        voters: voter,
        closes,
        required,
        quorum: whole("quorum"),
        pass: whole("pass"),
        private: given.private === true,
        notVoting: given["not-voting"] === true,
      };
      // Before anything is typed or signed. With --json, what is printed is for a program.
      if (given.private === true && !json) say(`${PRIVATE_WARNING}\n`);
      return withText(motionCreate, rest, message);
    },
    print: saySigned,
  }),
  command(motionList, {
    does: "list the votes you can see, counted from what you have",
    print({ motions }: Motions) {
      if (motions.length === 0) say(`There are no votes. Start one with "nntp2 motion create".`);
      else say(motions.map((m) => [`${m.key}`, ...motionLines(m, widthOf())].join("\n")).join("\n\n"));
    },
  }),
  command(motionPull, {
    does: "read the voters you do not follow, of one vote or of each open vote you are in",
    last: "ref",
    options: { yes: { type: "boolean" } },
    usage: "[<motion>] [--yes]",
    read: ({ ref, yes }) => Promise.resolve({ ...(ref === undefined ? {} : { ref }), confirm: yes === true }),
    async asks({ question }, { ref }) {
      // With no terminal, `failed` gives the question.
      if (question === undefined || !process.stdin.isTTY) return undefined;
      if (await agrees(question, "read them")) return { ref, confirm: true };
      say("Nothing was read.");
      return false;
    },
    print({ people, question }) {
      if (question !== undefined) return;
      if (people.length === 0) say("There was nobody to read.");
      for (const { name, problem } of people) say(problem === undefined ? `Read ${name}.` : `${name}: ${problem}`);
    },
    failed: ({ question }) =>
      question === undefined ? undefined : `nothing was read. ${question} Pass --yes to read them.`,
  }),
  command(voteCreate, {
    does: "vote on a motion, once and for good",
    args: ["ref"],
    options: { choice: { type: "string" } },
    usage: "<motion> --choice <n>|abstain",
    read({ ref, choice }, json) {
      if (choice === undefined) throw new UsageError("give --choice: the number of an option, or abstain");
      if (choice !== "abstain" && !/^[0-9]+$/.test(choice)) {
        throw new UsageError("--choice is the number of an option, or abstain");
      }
      if (!json) say(`${VOTE_WARNING}\n`);
      return Promise.resolve({ ref, choice: choice === "abstain" ? choice : Number(choice) });
    },
    print(voted) {
      if (voted.key === undefined) say("You voted the same already. Nothing was written.");
      else saySigned({ key: voted.key, ...(voted.notes === undefined ? {} : { notes: voted.notes }) });
    },
    unchanged: ({ key }) => key === undefined,
  }),
  command(resultCreate, {
    does: "sign the result of a vote that is over, after it is shown",
    args: ["ref"],
    options: { yes: { type: "boolean" } },
    usage: "<motion> [--yes]",
    async read({ ref, yes }) {
      if (yes !== true) return { ref };
      // What it would sign now, which signs nothing, so that it signs that and nothing else.
      const { shown } = await resultCreate.run({ ...config, root }, check(resultCreate, { ref }));
      return { ref, shown };
    },
    async asks({ question, shown }, { ref }) {
      if (question === undefined) return undefined;
      // With no terminal, `failed` gives the question.
      if (!process.stdin.isTTY) return undefined;
      if (await agrees(question, "sign it")) return { ref, shown };
      say("Nothing was signed.");
      return false;
    },
    print({ key, outcome, question }) {
      if (question !== undefined) return;
      say(outcome);
      if (key === undefined) say("You signed this result already. Nothing was written.");
      else saySigned({ key });
    },
    failed: ({ question }) =>
      question === undefined ? undefined : `nothing was signed. ${question} Pass --yes to sign it.`,
    unchanged: ({ key }) => key === undefined,
  }),

  command(itemEdit, {
    does: "sign the next version of your own content",
    args: ["ref"],
    options: { title: { type: "string" }, ...MESSAGE, ends: { type: "string" }, "leave-out": { type: "boolean" } },
    usage: "<content> [--title <t>] [-m <text>] [--ends <time | none>] [--leave-out]",
    read({ ref, title, message, ends, "leave-out": leaveOut }) {
      const rest = { ref, title, ends, leaveOut };
      // A new end for an event can be all that changes. The text then stays as it was.
      return ends !== undefined && message === undefined ? Promise.resolve(rest) : withText(itemEdit, rest, message);
    },
    print({ key, notes = [] }) {
      say(key);
      for (const note of notes) say(note);
      say(edited(Number(key.split("/")[2])));
      sayWaits();
    },
  }),
  command(itemRemove, {
    does: "delete your own content, or one version of it",
    args: ["ref"],
    options: { yes: { type: "boolean" } },
    usage: "<content>[/<version>] [--yes]",
    read: ({ ref, yes }) => Promise.resolve({ ref, confirm: yes === true }),
    async asks({ question }, { ref }) {
      // With no terminal, `failed` gives the question.
      if (question === undefined || !process.stdin.isTTY) return undefined;
      if (await agrees(question, "remove it")) return { ref, confirm: true };
      say("Nothing was removed.");
      return false;
    },
    print({ sent, notes = [], question }) {
      if (question !== undefined) return;
      sayRemoved(sent);
      for (const note of notes) say(note);
    },
    failed: ({ question }) =>
      question === undefined ? undefined : `nothing was removed. ${question} Pass --yes to remove it.`,
  }),

  command(itemFind, {
    does: "read one item that a link names and you do not have, from its author's repository, and keep no copy",
    args: ["ref"],
    usage: "<public key>/<contentid>",
    print({ item, link }) {
      if (item !== undefined) say(threadLines({ item, replies: [], reactions: [] }, widthOf()).join("\n"));
      else if (link.private) say(`A private item by ${link.name ?? startOf(link.author)}.`);
    },
    failed: ({ link }) => link.missing && (link.missing.problem ?? NO_ADDRESS),
  }),

  command(fileGet, {
    does: "write an image from a post to stdout, or to a file; one of a private post needs --item, the post that shows it",
    args: ["author", "name"],
    options: { item: { type: "string" }, out: { type: "string" } },
    usage: "<public key> <name> [--item <contentid>/<version>] [--out <path>]",
    async print(bytes, { out }) {
      if (out === undefined) process.stdout.write(bytes);
      else await fs.writeFile(out, bytes);
    },
  }),
  command(fileRemove, {
    does: "delete an image or a private file of yours that no post uses",
    args: ["name"],
    usage: "<name>",
    print: ({ sent }) => sayRemoved(sent),
  }),

  command(appShow, { does: "show which version of nntp2 this is, and what is new", print: sayApp }),
  command(appCheck, { does: "ask where nntp2 came from for a new version", print: sayApp }),
  command(appUpdate, {
    does: "get the new version that app show lists",
    options: { yes: { type: "boolean" } },
    usage: "[--yes]",
    read: ({ yes }, json) => confirmUpdate(yes === true, json),
    print({ commit }) {
      say(`Updated to ${commit?.slice(0, 12)}. If the app is running, stop it and run "npm start".`);
    },
  }),
];

/** How to call `commands`. */
function usageOf(commands: readonly Command[]): string {
  const lines = commands.map(({ usage, does }) =>
    usage.length > 40 ? `  nntp2 ${usage}\n${" ".repeat(49)}${does}` : `  nntp2 ${usage.padEnd(41)}${does}`,
  );
  return `usage:\n${lines.join("\n")}\nEach takes --json, to print its result as JSON.`;
}

const HELP: readonly (string | undefined)[] = ["--help", "-h"];

async function main([thing, action, ...args]: string[]): Promise<void> {
  if (thing === "help" || HELP.includes(thing)) {
    say(usageOf(COMMANDS));
    return;
  }
  const ofThing = COMMANDS.filter((c) => c.verb.thing === thing);
  if (ofThing.length > 0 && (action === "help" || HELP.includes(action))) {
    say(usageOf(ofThing));
    return;
  }
  const found = ofThing.find((c) => c.verb.action === action);
  // Only straight after the action: later it could be the value of an option.
  if (found !== undefined && HELP.includes(args[0])) {
    say(usageOf([found]));
    return;
  }
  if (found === undefined) {
    console.error(usageOf(ofThing.length > 0 ? ofThing : COMMANDS));
    process.exitCode = 2;
    return;
  }
  const json = args.includes("--json");
  try {
    try {
      await found.run(args, json);
    } finally {
      // One that came before the command failed, and that nothing above said.
      sayChoiceAside(choiceNotTold(), json);
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    process.exitCode = e instanceof UsageError || e instanceof WrongInput ? 2 : 1;
    if (json) {
      console.error(JSON.stringify({ error: message }));
      return;
    }
    console.error(clean(`nntp2 ${thing} ${action}: ${message}`));
    if (e instanceof UsageError) console.error(usageOf([found]));
  }
}

await main(process.argv.slice(2));
