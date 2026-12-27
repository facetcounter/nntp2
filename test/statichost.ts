/**
 * What the tests of publishing to a static host share: a directory as the host, which a stand-in for `fetchFile` reads.
 * Nothing reaches a network. Import it before anything in `src/`, which would otherwise have the real one.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { mock } from "node:test";
import * as real from "../src/fetchfile.ts";
import type { Target } from "../src/targets/target.ts";

export const HOST = "pub.example.com";
export const LOCATION = `files+https://${HOST}/`;

/** The host, which a test changes. `brian` makes it new. */
export const host = {
  /** The directory that is published to. */
  folder: "",
  /** What people get at the address, when it is not that directory. */
  served: undefined as string | undefined,
  /** What was done to the target. */
  steps: [] as string[],
  /** Called before each step. What it throws makes the step fail. */
  before: (() => undefined) as (step: string) => void,
};
const fetchFile: real.FetchFile = async (url) => {
  const file = path.join(host.served ?? host.folder, new URL(url).pathname);
  const raw = await fs.promises.readFile(file).catch(() => undefined);
  if (raw === undefined) throw new real.NotServed("the host has no such file (404)");
  return new Uint8Array(raw);
};
mock.module(new URL("../src/fetchfile.ts", import.meta.url).href, { exports: { ...real, fetchFile } });

const { directoryTarget } = await import("../src/targets/directory.ts");
// The real one, which notes each step.
mock.module(new URL("../src/targets/directory.ts", import.meta.url).href, {
  exports: {
    directoryTarget: async (...given: Parameters<typeof directoryTarget>): Promise<Target> => {
      const target = await directoryTarget(...given);
      const step = async <T>(name: string, work: () => Promise<T>) => {
        host.before(name);
        host.steps.push(name);
        return work();
      };
      return {
        ...target,
        put: (file, bytes) => step(`put ${file.slice(65)}`, () => target.put(file, bytes)),
        delete: (file) => step(`delete ${file.slice(65)}`, () => target.delete(file)),
      };
    },
  },
});

const { INDEX, indexedFiles, readIndex } = await import("../src/indexfile.ts");
const { createKeyFile } = await import("../src/own/keyfile.ts");
const { writeOwnPost } = await import("../src/own/items.ts");
const { updateOwnProfile } = await import("../src/own/profile.ts");
const { publishProfile } = await import("../src/own/publish.ts");
const { initRepository } = await import("../src/own/repository.ts");
const { targetFrom } = await import("../src/targets/target.ts");
const { tempDir } = await import("./helpers.ts");

/** A computer of Brian's, set up on the folder. */
export async function computer(keyFrom?: string) {
  const me = path.join(tempDir("ws"), "me");
  const keyFile = path.join(me, "identity.key");
  await initRepository(me, keyFile, { location: LOCATION }, undefined, targetFrom({ directory: host.folder }));
  if (keyFrom !== undefined) fs.copyFileSync(keyFrom, keyFile);
  return { me, keyFile };
}

/** Brian, who has published a profile to a new folder. */
export async function brian() {
  host.steps = [];
  host.before = () => undefined;
  host.served = undefined;
  host.folder = tempDir("public");
  const { me, keyFile } = await computer();
  const identity = await createKeyFile(me, keyFile);
  await updateOwnProfile(me, identity, { handle: "brianKantor" });
  const { state, pushed } = await publishProfile(me, keyFile);
  assert.equal(pushed, true);
  assert.deepEqual(state.warnings, []);
  return { me, keyFile, identity, key: identity.publicKey };
}
export type Brian = Awaited<ReturnType<typeof brian>>;

export const post = ({ me, identity }: Brian, text: string, images: Uint8Array<ArrayBuffer>[] = []) =>
  writeOwnPost(me, identity, { text, images: images.map((bytes) => ({ bytes, alt: "" })) });

/** The files in the folder, by their paths in the user's tree. */
export const inFolder = (key: string) =>
  fs
    .readdirSync(path.join(host.folder, key), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(path.join(host.folder, key), path.join(e.parentPath, e.name)).split(path.sep).join("/"))
    .sort();

/** Everything there is what the index says, with the private memory, which it does not name, and nothing else is. */
export function assertWhole(key: string): void {
  const index = readIndex(new Uint8Array(fs.readFileSync(path.join(host.folder, key, INDEX))), key);
  assert.deepEqual(inFolder(key), [INDEX, "private-memory.txt", ...indexedFiles(index).map(([file]) => file)].sort());
}
