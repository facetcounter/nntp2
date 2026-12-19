/**
 * The guide's script: the scenarios of docs/walkthrough.md, shortened, as
 * steps that run in `site/sim.ts`. Change this file when the walkthrough
 * changes.
 */
import type { ItemKey } from "../src/item.ts";
import type { Identity } from "../src/keys.ts";
import * as sim from "./sim.ts";

/** The people the simulations and the walkthrough run as. */
export const HANDLES = ["facetcounter-test", "brianKantor", "philLapsley"] as const;
const [ME, BRIAN, PHIL] = HANDLES;

/** What earlier steps made, for later steps to answer, edit or remove. */
interface Made {
  post?: ItemKey;
  reply?: ItemKey;
}

export interface Step {
  readonly title: string;
  /** Who acts, by handle. Their panels are marked. */
  readonly who: readonly string[];
  /** What they press. */
  readonly does: string;
  /** What each person then sees, and why. */
  readonly sees: string;
  /** The id in `site/contexts.ts` of what the cryptography page says about it. */
  readonly context: string;
  run(world: sim.World, made: Made): Promise<void>;
}

export const STEPS: readonly Step[] = [
  {
    title: "Three people, three key pairs",
    who: HANDLES,
    does: "facetcounter-test, Brian and Phil each make a key pair on their own machine, choose a handle, and publish a signed profile.",
    sees: "Nobody asked a server for an account. Each person is the public key under their name. Nobody follows anybody yet, so every feed is empty.",
    context: "identity",
    async run(world) {
      for (const handle of HANDLES) {
        await sim.createProfile(world, handle);
        sim.publish(world, handle);
      }
    },
  },
  {
    title: "Phil writes a post",
    who: [PHIL],
    does: "Phil types a title and some text and presses “Post”.",
    sees: "The post is signed with Phil's private key and saved on Phil's machine. Phil sees it, with a note that one change is not published. Nobody else can see it.",
    context: "signing",
    async run(world, made) {
      made.post = await sim.post(world, PHIL, "Hello", "Is anyone out there? This is my first post.");
    },
  },
  {
    title: "Phil publishes",
    who: [PHIL],
    does: "Phil presses “Publish”, reads the warning that publishing is permanent, and confirms.",
    sees: "The post is public now, and anyone may keep a copy of it. It is still in nobody else's feed, because nobody pulls from Phil.",
    context: "publishing",
    run(world) {
      sim.publish(world, PHIL);
      return Promise.resolve();
    },
  },
  {
    title: "Brian adds Phil as a connection",
    who: [BRIAN],
    does: "Phil gives Brian one line of text that holds Phil's public key and where Phil publishes. Brian pastes it into “Add connection”, checks the key, and publishes.",
    sees: "Brian sees Phil's post. Phil is not told and sees nothing new: a connection goes one way.",
    context: "connecting",
    async run(world) {
      await sim.connect(world, BRIAN, PHIL);
      sim.publish(world, BRIAN);
    },
  },
  {
    title: "Brian replies and reacts",
    who: [BRIAN],
    does: "Brian writes a reply, adds 👍, and publishes. Phil presses “Fetch”.",
    sees: "The reply and the 👍 are files in Brian's own repository, signed by Brian. Phil does not see them, because Phil does not pull from Brian.",
    context: "signing",
    async run(world, made) {
      made.reply = await sim.reply(world, BRIAN, made.post!, "I am. Welcome!");
      await sim.react(world, BRIAN, made.post!, "👍");
      sim.publish(world, BRIAN);
      await sim.fetchAll(world, PHIL);
    },
  },
  {
    title: "Phil adds Brian",
    who: [PHIL],
    does: "Brian gives Phil a connection line. Phil adds it and publishes.",
    sees: "Phil's reader checks Brian's files with Brian's public key, puts the reply under the post, and counts 👍 1. Each reader works the count out for itself, and it is stored nowhere.",
    context: "reading",
    async run(world) {
      await sim.connect(world, PHIL, BRIAN);
      sim.publish(world, PHIL);
    },
  },
  {
    title: "facetcounter-test adds Brian, and not Phil",
    who: [ME],
    does: "facetcounter-test adds Brian as a connection, with the alias “brian”, and publishes.",
    sees: "facetcounter-test's feed stays empty. The post that Brian's reply answers is Phil's, and facetcounter-test has no connection to Phil, so does not have it. Phil is a ghost here: the app shows a ghost by Brian's name, which leads to the people Brian answers.",
    context: "connecting",
    async run(world) {
      await sim.connect(world, ME, BRIAN, "brian");
      sim.publish(world, ME);
    },
  },
  {
    title: "facetcounter-test adds Phil",
    who: [ME],
    does: "facetcounter-test adds Phil too, with the alias “phil”, and publishes.",
    sees: "The post is there now, with Brian's reply under it. facetcounter-test sees the names “phil” and “brian”, the aliases facetcounter-test chose. A name comes from your own connections, never from what a stranger claims.",
    context: "connecting",
    async run(world) {
      await sim.connect(world, ME, PHIL, "phil");
      sim.publish(world, ME);
    },
  },
  {
    title: "Phil edits the post",
    who: [PHIL],
    does: "Phil presses “Edit”, changes the text, and publishes. Brian and facetcounter-test press “Fetch”.",
    sees: "Brian and facetcounter-test see the new text, marked “edited”, and Brian's reply says it answers an earlier version. Only Phil can edit the post, because nobody else can sign as Phil.",
    context: "removing",
    async run(world, made) {
      await sim.edit(
        world,
        PHIL,
        made.post!.id,
        "Is anyone out there? This is my first post, and now I know that someone is.",
      );
      sim.publish(world, PHIL);
      await sim.fetchAll(world, BRIAN);
      await sim.fetchAll(world, ME);
    },
  },
  {
    title: "Phil removes the post",
    who: [PHIL],
    does: "Phil presses “Remove”, confirms, and publishes. Brian and facetcounter-test press “Fetch”.",
    sees: "All three see a placeholder where the post was, with Brian's reply still under it. Removing changes what Phil's repository serves from now on. It does not reach copies that other people already made, and the reply is Brian's to keep.",
    context: "removing",
    async run(world, made) {
      sim.remove(world, PHIL, made.post!.id);
      sim.publish(world, PHIL);
      await sim.fetchAll(world, BRIAN);
      await sim.fetchAll(world, ME);
    },
  },
];

/** The world after the first `count` steps, for the same people each time. */
export async function play(identities: readonly Identity[], count: number, start: number): Promise<sim.World> {
  const world = sim.newWorld(HANDLES, identities, start);
  const made: Made = {};
  for (const step of STEPS.slice(0, count)) await step.run(world, made);
  return world;
}
