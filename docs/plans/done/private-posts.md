# Private posts

## Goal

A user can write a post that only the people they choose can read: one
person, several, or nobody but themselves. Everyone else sees that they
published something private, when, roughly how large it is and how many can
read it, and not who or what.

## Design

The rules under "Not built yet: encryption" in the
[keys-and-encryption skill](../../../.claude/skills/keys-and-encryption/SKILL.md)
apply. The encrypted post is in the author's public content repository, like
any other item.

### Encryption keys

The key exchange is `MLKEM768-X25519`: ML-KEM-768 and X25519 together, which
holds as long as either one does. An encrypted post is public for good, so
someone can save it now and open it when a quantum computer can break X25519.
WebCrypto in Node 26 has it.

1. Derive a 32-byte seed from the user's secret with HKDF-SHA-256, an empty
   salt and the info `nntp2 encrypt 1`. It is the `raw-seed` of the private
   key.
2. Publish the public half in the profile as `encrypt: 1 <2432 hex>`, 0 or 1
   times: 1,216 bytes. The number is the one in the label. The tool adds the
   header whenever it signs a profile.
3. A reader ignores an `encrypt` header that is malformed or given twice, and
   keeps the rest of the profile.
4. A person with no `encrypt` header cannot be chosen yet. The app shows them
   and says that they have to sign their profile with a newer version.

### A private item

An item with `type: application/x-nntp2-private` and no `title`, `ref` or
`file`. A reader treats one that has any of them as missing. Its body is
bytes, in this order:

| Part     | Bytes        | What it is |
|----------|--------------|------------|
| `commit` | 32           | SHA-256 of `nntp2 private commit 1` and the content key |
| `count`  | 1            | How many slots, 1 to 255 |
| `slots`  | 1168 x count | The content key, encrypted once to each reader, in random order |
| `salt`   | 32           | Random bytes, new each time the post is sealed |
| `sealed` | the rest     | The inner post, encrypted with the post key |

1. The content key is 32 random bytes, new for each version.
2. A slot is 1,120 bytes that `encapsulateBits` gives for the reader's
   encryption key, then the content key encrypted with the slot's key, 48
   bytes.
3. A slot's key is HKDF-SHA-256 of the shared secret from `encapsulateBits`,
   with an empty salt. The info is `nntp2 private slot 1`, then the SHA-256 of
   the item's `<public key>/<contentid>/<version>`, the 1,120 bytes and the
   reader's encryption key. They are hashed because HKDF in Node takes at
   most 1,024 bytes of info.
4. The post key is HKDF-SHA-256 of the content key with `salt` as its salt.
   The info is `nntp2 private post 1`, then the item's
   `<public key>/<contentid>/<version>`.
5. The item's key is in both so that nobody can copy the bytes into an item
   of their own and pass the post off as theirs.
6. Slots and `sealed` use AES-256-GCM with a nonce of zeros. That is safe only
   because every key encrypts exactly one thing. Never encrypt twice with one.
   The additional data of `sealed` is every byte before it.
7. `commit` makes every reader see the same post. Without it, an author could
   make one item that opens to different text for different readers.
8. The author always has a slot. `count` includes it.

The inner post is a 4-byte length, big-endian, then headers and a body in the
layout of a signed file without `sig` and `author`, then zeros up to the next
power of two, and at least 1,024 bytes in all. Its headers are:

| Header  | Count | Meaning |
|---------|-------|---------|
| `nntp2` | 1     | The format version of the inner post. The same as the outer one. |
| `type`, `title`, `ref` | as for an item | As for an item. `type` cannot be the private type. |
| `to`    | 0-254 | The public key of each reader but the author. |

A reader treats the item as missing unless all of these hold, besides the
rules for any item:

1. The inner `nntp2` is the same as the outer one.
2. No `to` is the author's or is given twice.
3. `count` is the number of `to` headers plus 1.

Rule 3 catches an author who adds a reader without naming them. It cannot
catch one who names one person and gives the slot to another, because a slot
does not say whose it is. So `to` is what the author says, and the app words
it that way.

### When the format changes

The [upgrade](format-upgrades.md) applies to the inner post too. Only
the author can bring it forward, as only they can sign it.

1. A reader brings an old private post forward in memory, as it does any
   item. It opens the post first, joins the outer `id`, `version` and
   `created` to the inner headers and body, and runs each changeset's `item`
   on that.
2. A changeset also gets the outer item, as it does any item. It must leave
   the body of one with the private type alone.
3. The "Upgrade" button seals the author's old private posts again. For each,
   it opens the post, brings it forward, and writes it at the same path with
   the same `id`, `version` and `created`. It keeps the content key,
   `commit`, `count` and `slots` as they are, makes a new `salt`, and
   encrypts the new inner post with the new post key.
4. So an upgrade keeps exactly the same readers, and needs the encryption key
   of none of them. Some may no longer be connections.
5. The `salt` must be new. With the old one, the same key and nonce would
   encrypt two texts, and the old one is in the git history for anyone to
   compare. So the functions that seal make the salt themselves, and take
   none from the caller.
6. The upgrade refuses to write a post whose `to` headers are not exactly the
   ones it had. The slots stay the same, so a changeset that altered `to`
   would make the post name people who are not its readers.
7. An upgrade leaves a private item of the user's own that does not open
   alone, and `publishState` does not count it as older.
8. An upgrade protects nothing: the old bytes stay in the history.
9. A change to the slots themselves, such as another key exchange, is not a
   changeset. It needs a new private type, and each reader's new key.

### Reading

1. The local server decrypts. The secret and the encryption key never reach
   the browser.
2. Try the user's key on every slot. A wrong slot gives a key that does not
   decrypt, and no error before that. An item with no slot for them is left
   out of the feed, with no placeholder.
3. An opened post is an ordinary post in the feed, marked private, with who
   can read it as the author says: "Brian says this is for you and
   facetcounter-test." On the user's own posts it says "You sent this to",
   and for one with no `to`, "Only you can read this."
4. Never write the opened text to disk. `me/` is published, and a cache
   elsewhere would outlive the post.
5. Keep what opened, and what did not, in the server's memory, by the
   SHA-256 of the file. Trying one slot takes about 1 ms, and the feed is
   read from disk each time, so a thousand posts with a few readers each
   would take seconds every time.

### Writing

1. "Post" gets a choice: "Public", the default, or "Private". Private lists
   your connections with a box for each. With none ticked, it says "Only you
   can read this."
2. For someone who does not have you as a connection, as their profile shows,
   say that they will not see it until they add you.
3. A reply or reaction to a private post is private, to the same readers. It
   cannot be made public: its `ref` would show which post it answers. Leave
   out, and name, a reader whose encryption key you do not have.
4. An edit keeps the readers, with a new content key and new slots. Before
   it is signed, name any reader whose encryption key you no longer have, who
   is left out. To change the readers, remove the post and write another.
   Someone who could read a version can keep it.
5. Before a private post is signed, and again in the publish dialog, say:
   "Only the people you chose can open this. It stays encrypted in public for
   good. If one of their keys ever leaks, it can be read. They can also copy
   it."
6. In the list of what is not published, call it "a private post", with no
   title.
7. Commands: `post --to <name>`, repeated, and `post --private` for only
   yourself. `reply` and `react` follow rule 3.

### Publishing

The warning for a private post is not the one for a public post, and someone
who is tired of one has not yet read the other. So the publish dialog asks
about each on its own.

1. The dialog has two sections, "Public" and "Private". Each has its own list
   of what is not published, its own warning, and its own "Don't show this
   again". The public warning stays as it is. The private one is in rule 5
   above.
2. Turning one question off leaves the other on. A user who turned off the
   question for public posts is still asked the first time they publish a
   private one.
3. The dialog opens when something is not published in a section whose
   question is on. It shows that section. For the other, it shows the section
   too if its question is on, and otherwise one line, such as "Also publishes
   2 public changes", so that nothing goes out unmentioned. A section with
   nothing in it does not show.
4. One button publishes everything. A publish is one commit, so the user
   cannot publish one section and hold back the other.
5. What stops a publish and the other warnings go above both sections.
   A commit that is not pushed yet, such as after a push that failed, goes
   by the files it changed: it counts in "Private" if it changed a private
   item, in "Public" if it changed anything else, and in both if it did both.
6. A `Change` in `src/views.ts` gets `private`, true for a private item. For
   a file that was removed, look at the committed one. `PublishState` gets
   how many of the `unpushed` commits count in each section.
7. `useAskBeforePublishing` takes which question it is about. The public one
   keeps the key it has in `localStorage`, so a choice already made holds.
   Both can be turned back on where "Ask before publishing" is, on the
   [Preferences page](preferences.md).
8. `nntp2 repository publish` prints the same two lists, each with its
   warning, and asks once. `--yes` answers for both.

### What it does not do

1. It does not hide that the author wrote something, when, its size to the
   nearest power of two, or how many can read it.
2. It has no forward secrecy. One leaked secret opens every private post its
   owner could ever read.
3. It does not prove who else can read a post. That is the author's word.
4. It does not suit a large group or a busy conversation. Every item, even a
   reaction, carries 1,168 bytes for each reader: about 60 KB for one to 50
   people. [Group keys](../todo/group-keys.md) is for that, with types of
   its own, so nothing here has to change for it.
5. It has no images. [Media](media.md) are public files. When private
   posts get them, each is encrypted with a random key of its own, and that
   key and the file's name go inside the sealed post, as "Decided" in
   [blob-storage](../todo/blob-storage.md) says.

[Signal](../todo/signal.md) asks what to do about point 1. This plan does not
wait for it: the rule for now is to accept it and say so.

## Steps

1. Ask someone who knows cryptography, and who did not write it, to review
   this design. The bytes cannot be changed once people publish them. Ask
   about sealing again with the same content key and a new salt in particular.
   Building need not wait for this. Merging does.
2. `src/seal.ts`: derive the key, seal, open and seal again, with WebCrypto
   only. It runs in Node and in a browser, as `src/keys.ts` does.
3. The `encrypt` header in `src/profile.ts`.
4. Open private items where a tree is read, for `readTrees` and for
   `readTree` on the user's own tree: editing, reacting and the list of what
   is not published all use it. Carry the readers to `src/views.ts`. Keep the
   results in memory.
5. Private posts in `src/signed.ts` and `src/own/upgrade.ts`, as "When the
   format changes" says.
6. Writing, replying, reacting and editing in `src/own/items.ts` and the API.
7. The commands, then the app.
8. The publish dialog, with `private` in `Change` and the second question.
9. Two more scenarios in the walkthrough: a post for one person, and one for
   two people where the third sees nothing.
10. Ask the same person to review `src/seal.ts` before anyone relies on it.

## Tests

1. Each reader and the author open a post. Nobody else does.
2. A change to any byte, or a copy signed by someone else or under another
   id or version, does not open.
3. Slots that hold different content keys do not open.
4. A private post made once, with its readers' keys, is kept in the tests and
   always opens to the same text, so a later change cannot make old posts
   unreadable. It is a file and not a comparison of new bytes, because
   `encapsulateBits` is random. `test/formats/1/` gets one too.
5. The public file holds no title, reader's key, `ref` or text of the post.
6. A reply and a reaction to a private post are private to the same readers.
7. A private item that cannot be opened never stops the rest of the feed.
8. No file under `me/` or the connections directory ever holds the opened
   text.
9. `PublishState` marks a new, an edited and a removed private item as
   private, and nothing else, and gives no title or reader.
10. With a trial changeset, an old private post reads the same before and
    after an upgrade, for each reader and the author. The upgrade works with
    no reader's profile at hand, keeps `slots` byte for byte, changes `salt`,
    and gives nobody else a way in. With a changeset that alters `to`, it
    writes nothing. Sealing the same post again twice gives two salts.
11. A post with a `to` too many or too few, one given twice, one that is the
    author, or an inner `nntp2` that is not the outer one is missing.
12. A commit with a private item whose push failed is in the "Private"
    section.
13. In the walkthrough, someone who turned off the question for public posts
    is asked when they publish a private one.

## Docs and skills

1. Format: the `encrypt` header, private items, what an upgrade does to
   them, and open question 2.
2. README: the commands, the feed, and what private does not hide.
3. keys-and-encryption skill: move what is built out of "Not built yet".
   The changing-the-format skill: the rule for changesets and
   private items.
4. The content, commands and app skills, and the walkthrough. Rule 3 under
   "The front end" in the app skill says that there are two questions.

## Done when

`npm run walkthrough` passes with the new scenarios: Phil writes to Brian,
Brian reads and replies, and facetcounter-test, connected to both, sees
neither. `npm run check` passes.

## Result

Built as planned and merged in #58, with no change to the number of the
format. Nobody has reviewed the cryptography.

| Part | Files |
|------|-------|
| Sealing | `src/seal.ts`, `src/private.ts`, `src/keys.ts` |
| Reading | `src/item.ts`, `src/profile.ts`, `src/signed.ts`, `src/tree.ts`, `src/connections.ts`, `src/feed.ts`, `src/views.ts` |
| Writing and upgrading | `src/own/items.ts`, `src/own/profile.ts`, `src/own/upgrade.ts`, `src/verbs/readers.ts` and the verbs for posts, replies, reactions and items |
| Publishing | `src/own/publish.ts`, `src/privacy.ts`, `src/git.ts` |
| The app | `Readers.tsx`, `useReaders.ts`, `Encryption.tsx`, `Publish.tsx` and `useAskBeforePublishing.ts` in `app/web/` |
| Tests | `test/private.test.ts`, `test/privateposts.test.ts`, `test/formats/1/`, cases in `test/upgrade.test.ts`, and scenarios 24 to 26 of the walkthrough |

What differs from the plan:

1. Steps 1 and 10, the two reviews by someone who knows cryptography, were
   not done, and it was merged without them. They are still to do, as
   [private-posts-review](../reviews/private-posts-review.md). No other plan
   waits for them.
