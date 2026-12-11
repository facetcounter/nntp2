# nntp2 edit and remove

## Goal

A user can edit their own posts and replies, and remove any of their own
content, from the command line or the app.

## Design

"Editing and removing" in the [format](../../docs/format.md) says an edit
is the next version and a removal deletes files. "Published is permanent"
in the [content skill](../../.claude/skills/content/SKILL.md) says what
both must say.

1. `nntp2 edit <content> [--title <t>] [-m <text>]` signs the next version
   of one piece of the user's own content. `<content>` is a content id, or
   a reference whose public key is the user's own; a version in it is
   ignored. The text comes from `-m` or standard input, as for `post`.
2. An edit keeps the earlier versions. Readers show the highest, marked
   edited. It keeps `type` and every `ref` of the latest version. It keeps
   the title unless `--title` is given; `--title ""` removes it.
3. A reaction cannot be edited: it says to remove it and react again.
4. It says: "Signed and saved as version N. Earlier versions stay in your
   repository, and anyone who fetched them may keep them. Nothing is
   published until you run `nntp2 publish`."
5. `nntp2 remove <content>[/<version>]` deletes every version of the
   content, or only the one version given, from the user's own tree, with
   `removeOwnItem` or the new `removeOwnVersion` in `src/store.ts`. It says
   `REMOVED`. Removing the last version removes the content id's directory.
6. App: the user's own posts and replies have "Edit", which opens the text,
   and for a post the title, in place, and "Remove", which asks in place
   and then shows `REMOVED`. `POST /api/items/edit` with
   `{ "ref", "title"?, "text" }` and `POST /api/items/remove` with
   `{ "ref" }` return the new `Feed`. A `ref` with someone else's public
   key is a 400. The app removes all versions.

## Steps

1. `src/store.ts`: `editOwnItem(meDir, identity, id, change)` and
   `removeOwnVersion(meDir, publicKey, id, version)`.
2. `src/cli.ts`: `edit` and `remove`.
3. `app/api.ts`, `app/web/api.ts` and `app/web/Feed.tsx`.

## Tests

1. `test/store.test.ts`: an edit writes version 2 with the same refs and
   type, keeps version 1, and keeps or removes the title as asked. Editing
   a reaction or content that is not there fails. Removing one version
   keeps the other; removing the last removes the directory.
2. `test/cli.test.ts`: `edit` and `remove` print their messages; someone
   else's public key and an unknown id exit 1; a bad argument exits 2.
3. `test/server.test.ts`: an edit returns a feed showing the new text,
   marked edited; a removal of a post with a reply leaves the reply under a
   placeholder.

## Docs and skills

1. README: `edit` and `remove` in the command list, and the feed under
   "The local app".
2. Commands skill, "Removing items": `remove` is a second command that
   deletes content; edits keep earlier versions.

## Done when

1. As philLapsley, `nntp2 edit` a post and publish; brianKantor fetches and
   sees the new text, marked edited. `nntp2 remove` it and publish; after a
   fetch it is gone for brianKantor.
2. `npm run check` passes.

## Result

Built as planned, on the branch `content-management`.

1. `src/store.ts`: `editOwnItem`, `removeOwnVersion`, and `edited`, the
   message after an edit. `removeOwnItem` now returns whether there was
   anything to delete.
2. `src/cli.ts`: `edit` and `remove`, which share `ownContent` to read
   `<contentid>[/<version>]` or a reference with the user's public key.
   Someone else's public key, or content that is not there, exits 1.
3. `app/api.ts`: `POST /api/items/edit` and `POST /api/items/remove`.
   `app/web/Feed.tsx`: "Edit" and "Remove" on the user's own items. "Edit"
   shows only for an item whose body is text.
4. Tests: `test/store.test.ts` (new), and new cases in `test/cli.test.ts`
   and `test/server.test.ts`.
5. Docs: README, and the commands skill under "Removing items".

Differences from the plan:

1. `remove` honours a version in a reference, as it does in
   `<contentid>/<version>`, while `edit` ignores one. So the key that
   `post` prints, which ends in `/1`, removes only version 1. Give the
   content id, or the reference without a version, to remove everything.
   The app always removes every version.

"Done when" was run against local bare repositories, through the CLI and
brianKantor's running app server: the edit showed as "phil edited",
marked edited, after a pull, and after `nntp2 remove <contentid>` and a
publish it was gone. The front end was not clicked through in a browser.
