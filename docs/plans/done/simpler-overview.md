# Simpler overview

## Goal

Someone who has only ever had accounts on platforms opens the site and sees
at once that taking part in nntp2 is publishing files they own, and that
their identity is a key pair that no server has to vouch for.

## Design

The overview makes two points, each with one picture, and nothing else.

1. **Ownership.** Three folders, yours, Brian's and Phil's, each marked
   with its owner and showing its files with their whole text. Beside them
   is the feed your reader combines them into, where each entry names the
   folder it is from. Each folder holds one post and one reply to someone
   else's file, so a reply is seen to belong to the person who wrote it.
   The visitor can add to and delete from their own folder only.
2. **Identity.** Three panels side by side: you make two keys, you sign,
   anyone checks. The visitor can change the copy a reader gets, as a
   dishonest server could, and see the check fail.

## Steps

1. `site/mix.ts` and `site/Mix.tsx`: the folders and the feed.
2. `site/signing.ts` and `site/Keys.tsx`: the three panels.
3. `site/index.html`: the words, and no cards that repeat the header.

## Tests

1. The feed holds the files of the folders that are pulled, and no others.
2. Adding and deleting a file changes its owner's folder alone, and a reply
   to a deleted post stays under a placeholder.
3. A copy checks with the signed words, and fails with any other words or
   with another author.

## Docs and skills

The `site` skill, where it says what the overview shows, and the README's
line about the site.

## Done when

`npm run site` shows both pictures, the first fits a screen 1280 by 800, and
`npm run check` passes.

## Result

Built as planned.

1. The switches that stopped pulling a repository, the reply form and the
   reaction are gone from the first picture. The guide on the verbs page
   shows replies, reactions and connections.
2. The step that made a connection is gone from the second picture, with
   `site/trust.ts`. The cryptography page explains connections.
3. The cards under the pictures are gone, because the header has the same
   links. A paragraph says what can be used today.
