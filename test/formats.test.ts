/**
 * Files of every version of the format there has been still read, as the
 * newest version has them. They are in `test/formats/<version>/`, and are
 * never changed. `scripts/format-fixtures.ts` wrote them.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { cleanImage, openImage } from "../src/image.ts";
import { loadIdentity } from "../src/keys.ts";
import { isReaction, reactionEmoji, readItem } from "../src/item.ts";
import { fetchedIn, memoryObject, readMemory, stoppedIn } from "../src/memory.ts";
import { groupsOf } from "../src/message.ts";
import { readProfile } from "../src/profile.ts";
import { formatRef } from "../src/ref.ts";
import { encryptionOf, MEMORY_FILE } from "../src/seal.ts";
import { FORMAT, InvalidFile } from "../src/signed.ts";
import { readTree } from "../src/tree.ts";
import { IMAGES } from "./images.ts";
import { MEMORY } from "./memories.ts";

const dir = path.join(import.meta.dirname, "formats");
/** The keys of tests 1 and 2 in RFC 8032, which are no secret: the author of every file, and who the private post is for. */
const AUTHOR = await loadIdentity("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
const READER = await loadIdentity("4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb");
const versions = fs.readdirSync(dir).map(Number);

test("every version of the format has its files", () => {
  assert.deepEqual(
    versions.sort((a, b) => a - b),
    Array.from({ length: FORMAT }, (_, i) => i + 1),
    "run scripts/format-fixtures.ts once the new version is final",
  );
});

for (const version of versions) {
  test(`files in version ${version} of the format read in the newest`, async () => {
    const [author] = fs.readdirSync(path.join(dir, String(version))) as [string];
    const { profile, items, sealed, files, problems } = await readTree(path.join(dir, String(version)), author, {
      checkFiles: true,
    });
    assert.deepEqual(problems, []);
    assert.equal(profile!.format, version);
    assert.equal(profile!.handle, "facetcounter-test");
    assert.equal(profile!.bio, "I count facets.\n\nSometimes twice.\n");
    assert.deepEqual(
      profile!.connections.map((c) => [c.publicKey[0], c.alias, c.others]),
      [
        ["b", "brian", [["since", "2026"]]],
        ["c", undefined, []],
      ],
    );
    assert.deepEqual(profile!.others, [{ key: "x-unknown", value: "a header that no reader knows" }]);

    const [post, edit, reply, reaction] = items;
    const plain = files.filter((name) => !name.endsWith(".sealed"));
    assert.deepEqual([plain.length, files.length], [1, 2]);
    assert.equal(items.length, 4);
    assert.ok(items.every((i) => i.format === version));
    const of = (id: string, n: number) => `${author}/${id.repeat(32)}/${n}`;
    assert.deepEqual(
      items.map((i) => formatRef(i.key)),
      [of("1", 1), of("1", 2), of("2", 1), of("3", 1)],
    );
    const text = (item: typeof post) => new TextDecoder().decode(item!.body);
    assert.deepEqual([post!.title, post!.files, post!.created], ["A square", plain, "2026-12-14T09:01:00Z"]);
    assert.equal(text(post), `Look:\n\n![a square](files/${plain[0]})\n`);
    assert.equal(text(edit), `Look closer:\n\n![a square](files/${plain[0]})\n`);
    assert.deepEqual([reply!.refs.map(formatRef), text(reply)], [[of("1", 2)], "Four sides.\n"]);
    assert.ok(isReaction(reaction!));
    assert.equal(reactionEmoji(reaction!), "👍");
    assert.deepEqual(
      sealed.map((i) => formatRef(i.key)),
      [of("4", 1), of("5", 1), of("6", 1), of("7", 1)],
    );
  });

  // What is published to someone must open for as long as they have their key.
  test(`the private post in version ${version} of the format opens for its author and its reader`, async () => {
    for (const who of [AUTHOR, READER]) {
      const encryption = await encryptionOf(who);
      const tree = await readTree(path.join(dir, String(version)), AUTHOR.publicKey, { encryption });
      assert.deepEqual([tree.problems, tree.sealed], [[], []]);
      const secret = tree.items.find((item) => item.title === "Between us")!;
      assert.deepEqual(
        [secret.title, new TextDecoder().decode(secret.body), secret.to, secret.refs.map(formatRef)],
        [
          "Between us",
          "Only two of us can read this.\n",
          [READER.publicKey],
          [`${AUTHOR.publicKey}/${"1".repeat(32)}`],
        ],
      );
    }
  });

  test(`the picture of a private post in version ${version} of the format opens for its author and its reader`, async () => {
    const repo = path.join(dir, String(version));
    for (const who of [AUTHOR, READER]) {
      const tree = await readTree(repo, AUTHOR.publicKey, { checkFiles: true, encryption: await encryptionOf(who) });
      const item = tree.items.find((i) => i.title === "A picture between us")!;
      const [name, ...others] = item.files;
      assert.deepEqual(others, []);
      assert.equal(new TextDecoder().decode(item.body), `Look:\n\n![a sealed square](files/${name})\n`);
      const bytes = new Uint8Array(fs.readFileSync(path.join(repo, AUTHOR.publicKey, "files", name!)));
      const picture = await openImage(item.fileKeys!.get(name!)!, bytes);
      assert.ok(Buffer.from(picture!).equals((await cleanImage(IMAGES.jpg)).bytes));
    }
  });

  test(`the private memory in version ${version} of the format opens for its author, and is no profile and no item`, async () => {
    const at = `${AUTHOR.publicKey}/${MEMORY_FILE}`;
    const raw = new Uint8Array(fs.readFileSync(path.join(dir, String(version), at)));
    const { saved, parts } = await readMemory(raw, at, AUTHOR.publicKey, await encryptionOf(AUTHOR));
    assert.equal(saved, "2026-12-14T09:09:00.000Z");
    assert.deepEqual(memoryObject(parts), MEMORY);
    assert.deepEqual([...stoppedIn(parts)], MEMORY.stopped);
    assert.deepEqual(Object.fromEntries(fetchedIn(parts)), MEMORY.fetched);
    await assert.rejects(readProfile(raw, AUTHOR.publicKey), InvalidFile);
    await assert.rejects(readItem(raw), InvalidFile);
    await assert.rejects(readMemory(raw, at, AUTHOR.publicKey, await encryptionOf(READER)), InvalidFile);
  });

  test(`a message in version ${version} of the format, and one that gives its group a title`, async () => {
    const encryption = await encryptionOf(READER);
    const tree = await readTree(path.join(dir, String(version)), AUTHOR.publicKey, { encryption });
    const [group, ...rest] = await groupsOf(READER.publicKey, tree.items);
    assert.deepEqual([group!.title, rest], ["Bike trip", []]);
    assert.deepEqual(
      group!.messages.map(({ latest }) => [new TextDecoder().decode(latest.body), latest.groupTitle]),
      [
        ["Shall we go?\n", undefined],
        ["Bike trip", "Bike trip"],
      ],
    );
  });
}
