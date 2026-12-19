/**
 * The first picture on the entry page: three people's folders of files,
 * and the feed a reader makes by combining them. This file fills the folders
 * and says what each file in one is. No React and no DOM.
 */
import type { Item, ItemKey } from "../src/item.ts";
import type { Identity } from "../src/keys.ts";
import * as sim from "./sim.ts";
import { HANDLES } from "./steps.ts";

const [ME, BRIAN, PHIL] = HANDLES;

/** Three folders. Each holds one post, and one reply to a file in another. */
export async function newMix(identities: readonly Identity[], start: number): Promise<sim.World> {
  const world = sim.newWorld(HANDLES, identities, start);
  const say = async (handle: string, text: string, to?: ItemKey): Promise<ItemKey> => {
    const key = await (to === undefined ? sim.post(world, handle, "", text) : sim.reply(world, handle, to, text));
    sim.publish(world, handle);
    return key;
  };
  const phils = await say(PHIL, "Is anyone out there?");
  const brians = await say(BRIAN, "Lunch on Friday?");
  const mine = await say(ME, "Hello from my own folder.");
  await say(BRIAN, "I am. Welcome!", phils);
  await say(ME, "I'll be there.", brians);
  await say(PHIL, "Hello back, from mine.", mine);
  return world;
}

/** One file in a folder, as the picture shows it. */
export interface FileView {
  /** `<public key>/<contentid>` of the content this file is a version of. */
  readonly content: string;
  readonly id: string;
  /** The version this file is, which a reply to it names. */
  readonly key: ItemKey;
  /** Where the file is inside its author's folder, shortened. */
  readonly path: string;
  readonly text: string;
  /** For a reply: whose file it answers. */
  readonly replyTo?: string;
}

/** What one item is, for the list of files in its author's folder. */
function describe(world: sim.World, item: Item): FileView {
  const { author, id, version } = item.key;
  const ref = item.refs[0];
  const target = world.people.find((p) => p.identity.publicKey === ref?.author)?.handle;
  return {
    content: `${author}/${id}`,
    id,
    key: item.key,
    path: `${id.slice(0, 6)}…/${version}.txt`,
    text: new TextDecoder().decode(item.body),
    ...(target === undefined ? {} : { replyTo: target }),
  };
}

/** The files one person has published, oldest first. */
export async function filesOf(world: sim.World, handle: string): Promise<FileView[]> {
  return (await sim.publishedItems(world, handle))
    .sort((a, b) => Date.parse(a.created) - Date.parse(b.created))
    .map((item) => describe(world, item));
}

/** Writes a post as one person, or a reply when it has a file to answer, and publishes it. */
export async function write(world: sim.World, handle: string, text: string, to?: ItemKey): Promise<void> {
  await (to === undefined ? sim.post(world, handle, "", text) : sim.reply(world, handle, to, text));
  sim.publish(world, handle);
}

/** Deletes one of a person's own files and publishes their folder without it. */
export function erase(world: sim.World, handle: string, id: string): void {
  sim.remove(world, handle, id);
  sim.publish(world, handle);
}
