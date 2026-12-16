# index.json

## Goal

Every content repository has an index: one file that lists everything its
owner publishes, with the hash of each file. A reader who cannot list a
directory, as on a CDN or in a browser, can then find a user's posts and
fetch only what changed.

## Design

"The index" in the [format](../../docs/format.md) says what it is for: it is
derived, it is not signed, and a wrong one can hide a file and never forge
one. This plan gives it a shape.

### The shape

`<public key>/index.json` is UTF-8 JSON:

```json
{
  "nntp2": 1,
  "author": "<public key>",
  "profile": "<sha256>",
  "items": {
    "<contentid>": {
      "versions": { "1": "<sha256>", "2": "<sha256>" },
      "created": "2026-12-09T03:57:46Z",
      "type": "text/markdown",
      "title": "Hello",
      "refs": ["<public key>/<contentid>/1"]
    }
  },
  "files": ["<sha256>.jpg"]
}
```

1. `nntp2` is the format version. A reader that meets a newer one says to
   update nntp2, as the plan `format-upgrades` does for a file.
2. Each `<sha256>` is the hash of the whole file, as 64 lowercase hex
   characters. An image needs none beside it, because its name is its hash.
3. `created`, `type`, `title` and `refs` are those of the latest version.
   `title` and `refs` are left out when the item has none. They let a reader
   sort and thread before it fetches an item. They are claims until the item
   is fetched and verified, so nothing is shown from them alone.
4. A reader ignores members it does not know, so more can be added.
5. The same tree always gives the same bytes: content ids and names in order,
   versions by number, members in the order above, two spaces of indent and
   one newline at the end. So there is no time in it, and a tool can tell a
   stale index by comparing.

A private post is in the index as any item is. Its `type` says that it is
private, which its file says already.

### Writing it

1. `src/indexfile.ts` has `buildIndex`, from what a tree holds, and
   `readIndex`, which checks every name and hash and throws `InvalidFile`. It
   uses no Node modules, so a browser can read an index with it.
2. `Tree` in `src/tree.ts` gets `hashes`: each signed file's path and SHA-256,
   taken as it is read.
3. `publish` writes the index after it has checked the tree
   and before it commits. Nothing else writes it, so a post that is not
   published yet is not in it.
4. A missing or stale index is not a change by itself. `publishState` leaves
   it out of `changes`, and the next publish of anything brings it up to
   date. Otherwise everyone would have something to publish after an update
   of nntp2, though they had written nothing.
5. `publish` commits it with the rest, though it is not in the list it
   showed. The publish dialog says: "The list of what you publish is updated
   too."

### Reading it

Nothing in the tools reads an index from a git repository: they have the
files. [static-hosting](../ready/static-hosting.md) is the first to read one.

## Steps

1. The shape in `docs/format.md`.
2. `src/indexfile.ts`, with its tests.
3. `hashes` in `readTree`, and the index in `publish`.
4. The sentence in the publish dialog and in the command.

## Tests

1. A tree with a profile, an edit, a reply, a reaction and an image gives the
   index in the format's example shape, and `readIndex` reads it back.
2. The same tree read in another order gives the same bytes.
3. `readIndex` refuses a name with `..` or `/`, a bad hash, a version of `0`
   and JSON that is not an object. It ignores a member it does not know.
4. A publish commits an index that matches the tree, after a post, an edit
   and a removal. `publishState` is empty afterwards.
5. With no index and nothing else changed, there is nothing to publish.
6. A connection with no index, or a wrong one, reads as before.

## Docs and skills

1. "The index" in the [format](../../docs/format.md).
2. "Publishing" in the [commands skill](../../.claude/skills/commands/SKILL.md):
   only `publish` writes the index.
3. The README's file list gains `src/indexfile.ts`.

## Done when

After a publish, `index.json` on the host lists every file in the tree with
the hash that `shasum -a 256` gives, and `npm run check` passes.

## Result

Built as planned.

| Part | Files |
|------|-------|
| The shape, building and reading | `docs/format.md`, `src/indexfile.ts`, `checkFormat` in `src/signed.ts` |
| Hashes | `hashes` in `src/tree.ts` |
| Publishing | `src/own/publish.ts` |
| The sentence | `INDEX_NOTE` in `src/privacy.ts`, `src/cli.ts`, `app/web/Publish.tsx` |
| Tests | `test/indexfile.test.ts`, and cases in the tests of the tree, the command, the server and the dialog |

What the plan does not say:

1. A private item that was opened is in the index as it is from outside, with
   no title and no refs. `publish` reads the tree with the user's key, so
   `buildIndex` sees what is inside and has to leave it out.
2. The index does not decide whether a commit that is not pushed is public or
   private. Every publish changes it, so a commit of a private post alone
   would otherwise count as a public one too, and ask the public question.
3. An `index.json` that is a link or a directory is a problem in the tree, as
   for any other name, and stops a publish. What is inside such a directory
   would otherwise go out.
4. `readIndex` leaves out an image of a kind it does not know, and refuses any
   other bad name. The format says that another kind may be added later.
5. The sentence shows only when there is something to commit. A commit that was
   not pushed has its index already.
6. The skill for the structure and the format said that a tool which finds a
   stale index rebuilds it. They now say that the next publish does.
