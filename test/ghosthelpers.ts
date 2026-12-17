/** What the tests of ghosts share: three people, and writing and publishing as them. Nothing reaches a network. */
import fs from "node:fs";
import path from "node:path";
import { type Item, readItem, writeItem } from "../src/item.ts";
import { type Connection, writeProfile } from "../src/profile.ts";
import { connectionCreate, connectionPull } from "../src/verbs/connection.ts";
import { feedOf } from "../src/verbs/feed.ts";
import { ghostList } from "../src/verbs/ghost.ts";
import type { Paths, Verb } from "../src/verbs/verb.ts";
import type { ThreadView } from "../src/views.ts";
import { git, publishedUser, type RemoteUser, setUpUser, tempDir } from "./helpers.ts";

// The address of a ghost comes from someone else, so git is told to read none that is a path. The people here publish
// at paths, so these tests allow it, as a user could. One test takes this away again.
export const allowPaths = path.join(tempDir("config"), "gitconfig");
fs.writeFileSync(allowPaths, '[protocol "file"]\n allow = always\n');
process.env["GIT_CONFIG_GLOBAL"] = allowPaths;

export const bytes = (s: string) => new TextEncoder().encode(s);
export const run = <Input, Result>(verb: Verb<Input, Result>, paths: Paths, given: object = {}) =>
  verb.run(paths, verb.input(given));

/** A `connection` line for someone. */
export const line = (to: Pick<RemoteUser, "identity" | "url">, names: Partial<Connection> = {}): Connection => ({
  publicKey: to.identity.publicKey,
  type: "pull",
  location: to.url,
  others: [],
  ...names,
});

/** Publishes a profile that follows `connections`. */
export async function follow(user: RemoteUser, handle: string, connections: readonly Connection[]): Promise<void> {
  const raw = await writeProfile(user.identity, { handle, connections });
  fs.writeFileSync(path.join(user.work, user.identity.publicKey, "profile.txt"), raw);
  push(user);
}

export function push(user: RemoteUser): void {
  git(user.work, "add", "-A");
  git(user.work, "commit", "-qm", "more", "--allow-empty");
  git(user.work, "push", "-q", "origin", "main");
}

let minute = 0;
/** Signs an item and puts it in the user's working copy. `push` publishes it. Each is a minute after the last. */
export async function write(
  user: RemoteUser,
  text: string,
  to?: Item,
  more: Partial<Parameters<typeof writeItem>[1]> = {},
) {
  const { raw, key } = await writeItem(user.identity, {
    created: new Date(Date.parse("2026-12-01T10:00:00Z") + 60_000 * minute++).toISOString(),
    ...(to === undefined ? {} : { refs: [to.key] }),
    body: bytes(text),
    ...more,
  });
  const file = path.join(user.work, key.author, key.id, `${key.version}.txt`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, raw);
  return readItem(raw, key);
}
export const publish = async (...args: Parameters<typeof write>) => {
  const item = await write(...args);
  push(args[0]);
  return item;
};
export const refOf = ({ key }: Item) => `${key.author}/${key.id}`;

/** What each thread says, with its replies under it. */
export const outline = (threads: readonly ThreadView[]): unknown[] =>
  threads.map((t) => {
    const said = t.item === undefined ? "missing" : `${t.item.ghost ? "ghost: " : ""}${t.item.text}`;
    return t.replies.length === 0 ? said : [said, ...outline(t.replies)];
  });

/** Facet follows Phil. Phil follows Brian, whom facet does not follow. */
export async function three() {
  const [phil, brian] = await Promise.all([publishedUser("philLapsley"), publishedUser("brianKantor")]);
  await follow(phil, "philLapsley", [line(brian, { handle: "brianKantor", alias: "brian" })]);
  const me = await setUpUser("facetcounter-test");
  const paths = {
    meDir: me.me,
    keyFile: me.keyFile,
    connectionsDir: tempDir("connections"),
    ghostsDir: path.join(tempDir("cache"), "ghosts"),
  };
  await run(connectionCreate, paths, { location: phil.url, alias: "phil" });
  const keyOfPhil = phil.identity.publicKey;
  return {
    me,
    phil,
    brian,
    paths,
    pull: () => run(connectionPull, paths),
    /** The number beside Phil's name. Undefined when there is no ghost. */
    mark: async () => (await feedOf(paths)).ghosts[keyOfPhil]?.latest,
    list: () => run(ghostList, paths, { connection: "phil" }),
    philCopy: path.join(paths.connectionsDir, "phil"),
    brianCopy: path.join(paths.ghostsDir, brian.identity.publicKey),
  };
}
