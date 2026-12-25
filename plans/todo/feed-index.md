# Feed index

The server reads and verifies every tree on disk for each request to the
feed, and a pull reads the whole tree again. When that gets slow, remember
what was verified outside the content repositories, in an index that can be
deleted and rebuilt from them, as "Content repositories outlive the tools"
in the structure skill says. Only what changed is then looked at.

Private items cost more. `openContent` in `src/private.ts` opens every one
the first time the feed is read after the app starts, tries every slot of
those that are not for the user, and remembers the answers in memory only.

## Open questions

1. Measure first: the time of one pull and of one request to the feed, each
   split into git, reading and verifying, and opening private items. The
   simulated users are small, so they show the proportions and not how slow
   a real user's content is.
2. At what number of items reading everything becomes too slow to bear?
3. Where the index lives, and what it is keyed on. The hash of each file
   would need no file times and no commit ids: is that enough?
4. How the app learns which files changed: what git says differs between
   two commits, the hashes in `index.json`, or the list of changes in
   [signed-index](signed-index.md).
5. Whether the index is trusted as it is read, or checked. Whoever can
   write it could make a forged item look verified.
6. Whether to remember on disk, by the hash of the file, which private
   items did not open for the user, so that they are not tried again after
   a restart. It writes no opened text. What it tells someone who reads the
   disk about which items the user can read.
7. Whether private items that are for the user open as the feed reaches
   them, newest first, and not all at once. The `to`, the thread and the
   links of an item are inside the seal, so the feed cannot place or count
   one that is not opened. What it shows until then.
8. Whether [git-answers-per-action](git-answers-per-action.md) is part of
   this or beside it.
