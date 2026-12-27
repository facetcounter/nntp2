/**
 * Writes `test/formats/<version>/`: one user's tree as this version of the
 * format has it. Run it once for each new version of the format, when that
 * version is final, and commit what it wrote. A later nntp2 must always be
 * able to read it, so it is never written again.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { cleanImage, imageMarkdown, sealImage } from "../src/image.ts";
import { type NewItem, REACTION_TYPE, writeItem } from "../src/item.ts";
import { loadIdentity } from "../src/keys.ts";
import { writeMemory } from "../src/memory.ts";
import { writeProfile } from "../src/profile.ts";
import { encryptionOf, MEMORY_FILE } from "../src/seal.ts";
import { FORMAT } from "../src/signed.ts";
import { IMAGES } from "../test/images.ts";
import { MEMORY } from "../test/memories.ts";

/** Not a secret: the key of test 1 in RFC 8032, which is in `test/signing.test.ts` too. */
const identity = await loadIdentity("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");

/** Nor is this one, of test 2. The private post is for its owner. */
const phil = await loadIdentity("4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb");

const dir = path.join(import.meta.dirname, "../test/formats", String(FORMAT));
await fs.mkdir(path.dirname(dir), { recursive: true });
// Fails if it is there.
await fs.mkdir(dir);

async function save(file: string, bytes: Uint8Array): Promise<void> {
  const to = path.join(dir, identity.publicKey, file);
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.writeFile(to, bytes, { flag: "wx" });
}

await save(
  "profile.txt",
  await writeProfile(identity, {
    handle: "facetcounter-test",
    updated: "2026-12-14T09:00:00Z",
    bio: "I count facets.\n\nSometimes twice.\n",
    connections: [
      {
        publicKey: "b".repeat(64),
        type: "pull",
        location: "https://example.com/brianKantor-nntp2.git",
        handle: "brianKantor",
        alias: "brian",
        others: [["since", "2026"]],
      },
      { publicKey: "c".repeat(64), type: "pull", location: "git@example.com:philLapsley-nntp2.git", others: [] },
    ],
    others: [{ key: "x-unknown", value: "a header that no reader knows" }],
  }),
);

await save(
  MEMORY_FILE,
  await writeMemory(identity, { saved: "2026-12-14T09:09:00.000Z", parts: new Map(Object.entries(MEMORY)) }),
);

const text = (s: string) => new TextEncoder().encode(s);
const { name, bytes } = await cleanImage(IMAGES.png);
await save(`files/${name}`, bytes);
const sealed = await sealImage(IMAGES.jpg);
await save(`files/${sealed.name}`, sealed.bytes);

const post = { author: identity.publicKey, id: "1".repeat(32) };
/** A message is from its author to Phil. */
const toPhil = {
  readers: [{ publicKey: phil.publicKey, encryptKey: (await encryptionOf(phil)).encryptKey }],
  members: [
    { publicKey: identity.publicKey, location: "https://example.com/facetcounter-test-nntp2.git" },
    { publicKey: phil.publicKey, location: "https://example.com/philLapsley-nntp2.git" },
  ],
};
const items: (NewItem & { id: string })[] = [
  {
    id: post.id,
    created: "2026-12-14T09:01:00Z",
    title: "A square",
    files: [name],
    body: text(`Look:\n\n${imageMarkdown(name, "a square")}\n`),
  },
  {
    id: post.id,
    version: 2,
    created: "2026-12-14T09:02:00Z",
    title: "A square",
    files: [name],
    body: text(`Look closer:\n\n${imageMarkdown(name, "a square")}\n`),
  },
  { id: "2".repeat(32), created: "2026-12-14T09:03:00Z", refs: [{ ...post, version: 2 }], body: text("Four sides.\n") },
  { id: "3".repeat(32), created: "2026-12-14T09:04:00Z", type: REACTION_TYPE, refs: [post], body: text("👍") },
  {
    id: "4".repeat(32),
    created: "2026-12-14T09:05:00Z",
    title: "Between us",
    refs: [post],
    body: text("Only two of us can read this.\n"),
    readers: toPhil.readers,
  },
  { id: "5".repeat(32), created: "2026-12-14T09:06:00.000Z", body: text("Shall we go?\n"), ...toPhil },
  {
    id: "6".repeat(32),
    created: "2026-12-14T09:07:00.000Z",
    body: text("Bike trip"),
    groupTitle: "Bike trip",
    ...toPhil,
  },
  {
    id: "7".repeat(32),
    created: "2026-12-14T09:08:00Z",
    title: "A picture between us",
    files: [sealed.name],
    fileKeys: new Map([[sealed.name, sealed.key]]),
    body: text(`Look:\n\n${imageMarkdown(sealed.name, "a sealed square")}\n`),
    readers: toPhil.readers,
  },
];
for (const item of items) await save(`${item.id}/${item.version ?? 1}.txt`, (await writeItem(identity, item)).raw);
console.log(`wrote ${dir}`);
