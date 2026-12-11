---
name: content
description: Read this when you add a kind of content, change what is stored in a content repository, or write code that reads someone else's content.
---

# Content

## What content is

1. A user's content is everything they publish: posts, responses, reactions,
   and their profile with its connections.
2. All of a user's content lives in that user's content repository, and
   nowhere else. See "Content repositories" in the [format](../../../docs/format.md).
3. A response or a reaction belongs to the person who made it, not to the
   author of the item it refers to. Store it in the responder's repository,
   as an item with a `ref` header. A reaction is an item of type
   `application/x-nntp2-reaction`, defined under "Reactions" in the format.
   `REACTION_TYPE` and `isEmoji` in `src/item.ts` hold its rules, so the
   writer and the reader share them.
4. Do not add a feature that stores one user's content in another user's
   repository. That includes reply lists, reaction counts and mentions. The
   reader works these out from the repositories it has.
5. A reader counts reactions when it builds the feed and never stores the
   count, not even in the reader's own tree. A stored count would be wrong
   the moment anyone adds or removes one.
6. A new kind of content is an item with its own `type`, or a new header in
   the profile. Do not add a second file format or a second place to keep
   things.

## The owner controls it

1. A user may change their own content repository in any way, at any time.
   They may edit, remove single items, remove everything, or take the
   repository off the internet.
2. Only the owner writes to a content repository. The tool writes to `me/`
   when the user asks it to. In `connections/`, the tool fetches and reads,
   and never creates, edits or commits anything.
3. Do not build anything that depends on content staying put. There is no
   permanent link, no guarantee that a version stays unchanged, and no
   guarantee that a repository is there tomorrow.
4. Control ends at the owner's own repository. See "Published is permanent".

## Published is permanent

1. Assume that anything published stays on the internet forever. The owner
   can change or remove their own copy. They cannot change what other people
   already fetched, copied or quoted.
2. Never tell a user that removing or editing content makes it gone. Say
   what the command did: it changed what their repository serves from now on.
3. A command that removes or edits content must say that copies may remain.
   That includes the content repository's own git history, which still
   holds every version ever pushed.
4. Tell the user this in plain words before every publish, and do not
   publish until they have seen it. The tools keep no record of what a user
   has seen, so the warning is shown each time.
5. Do not build a feature whose safety depends on recalling content: no
   "unsend", no expiring posts, no delete-for-everyone.
6. The same applies to the profile and its connections. A removed connection
   was still publicly listed for as long as the line was there.

## Reading other people's content

1. Missing content is normal, not an error. A missing user, repository,
   item, version, profile or connection must never stop the rest of a page
   or thread from showing. The cases are listed under "What a reader must
   tolerate" in the format.
2. Show a placeholder where something is missing, and keep everything that
   depends on it. A response to a removed post still shows.
3. Never throw past the code that reads one file. Read each file on its own,
   and turn a failure into "missing" there.
4. Treat a file that fails verification as missing. Do not show any part of
   it, and do not show it with a warning.
5. Show a connection's content as it is in the newest copy of their repository
   that the reader has fetched. Content they edited shows as edited, and
   content they removed stops showing. This is a courtesy the reader extends
   by default. It is not a promise the format can make, and other readers
   may behave differently.
6. Do not dig removed content out of a clone's git history to show it.
7. When a connection's repository cannot be reached, keep showing the last copy
   fetched, and say when it was fetched.

## Signed

1. All content is signed by its owner. The item and profile readers in
   `src/item.ts` and `src/profile.ts` verify before returning anything.
2. Do not add a way to publish or show unsigned content. Anonymous content
   is not supported.
3. A file belongs to the user whose key signed it and whose tree it sits in.
   Both must agree. Pass the expected key or user to `readItem` and
   `readProfile` whenever the file came from a path.
