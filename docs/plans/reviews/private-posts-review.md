# Cryptographic review of private posts

## Goal

Before people rely on private posts, someone who did not write them shows that
their cryptography does what the [format](../../format.md) and the
[private-posts](../done/private-posts.md) plan promise, or shows where it does not.
Each question below ends with an answer and its reason. Each fault is fixed,
or the format is changed, while as little as possible has been published
under it.

## Design

### Why now

Private posts were merged in #58 before this review, which steps 1 and 10 of
the private-posts plan ask for. This plan is how it is done.

The bytes that `src/seal.ts` writes cannot change once people publish them: a
file in `test/formats/` has to open for ever, and another way of sealing needs
a new `type`. Every private post published before the review ends makes a
change to the format cost more, so the sooner the review is done the better.
No other plan waits for it, and those that build on private posts can be built
first. Until it ends, the README says that private posts are not reviewed yet.

### What is reviewed

`main` from #58 on, as it is when the review starts. These files, in the
order that a fault would cost:

| Part | Files |
|------|-------|
| Sealing and opening | `src/seal.ts` |
| What is sealed, and the rules a reader checks | `src/private.ts`, the private parts of `src/item.ts` and `src/tree.ts` |
| The encryption key in the profile | `encryptKey` and the `encrypt` header in `src/profile.ts`, and where `src/own/profile.ts` adds it |
| Sealing again in an upgrade | `src/own/upgrade.ts` and `again` |
| Where the secret and the opened text go | `src/verbs/`, `app/server/`, `app/web/` (with `Encryption.tsx` and `webcrypto.d.ts`) |
| The spec | "Private items" and "Encryption keys" in `docs/format.md` |

Who can see a private post, the wording of warnings and the publish dialog are
not in scope, except where the words promise more than the cryptography gives.

### Two passes

1. **The first pass is by agents.** It uses fresh sessions that did not write
   the code, and follows the
   [adversarial-review skill](../../../.claude/skills/adversarial-review/SKILL.md)
   with the questions below. It answers what code and tests can settle, and
   writes the tests that show each answer.
2. **The second pass is by a person who knows cryptography.** The user chooses
   who. They get the packet under "What the reviewer gets", with the first
   pass's answers, and are asked for the questions marked **(R)** above all.
   The first pass does not replace this one: the private-posts plan asks for
   a person, and an agent can be wrong in the same way the code is.

### The threat model

Write this first, as a page in the packet, so that every answer is measured
against the same thing. The attackers are:

1. **Anyone.** They read every public repository, with all its history, and
   keep it for ever, including until a quantum computer can break X25519.
2. **A reader.** They can open the post, so they know its content key. They
   can publish anything as themselves.
3. **The author, acting in bad faith.** They want readers to see different
   posts, to name readers falsely, or to make a reader's app fail.
4. **Someone with a bad encryption key.** They publish any 1,216 bytes as
   their `encrypt` header, signed by their own profile.

What is promised against each, from "What it does not do" in the
private-posts plan: anyone learns only that something was published, when,
its size to a power of two, and how many can read it; a reader cannot pass a
post off as someone else's or change what the others see; the author cannot
make readers see different posts, but can misname who reads it; there is no
forward secrecy and no deniability.

### Questions

Each answer says yes or no, why, and which test shows it. **(R)** marks the
ones that a person who knows cryptography has to answer, whatever the first
pass found.

"First pass" under a question is the answer of the agents that is left after
the fourth session of step 4. The
[record](../../reviews/crypto/2026-12-28-private-posts-first-pass.md) of that
review says what was read, which checks were broken, and what each finding is
that an answer names by its number. The tests that an answer says were run were
written for the review and are not in this repository, unless a file is named.
All of it was on Node 26.15.1.

#### The key exchange

1. **(R)** Which construction is `MLKEM768-X25519` in WebCrypto in Node
   26.14: X-Wing, or the combiner in the CFRG drafts for hybrid KEMs? Does
   its combiner take in the X25519 ciphertext and public key, so it holds
   while either half holds? Name the document and its version in the format.

   **First pass.** In Node 26.15.1 it gives what X-Wing gives. **Needs a
   person who knows cryptography** for the document and its version, and for
   whether the combiner is enough. A test built X-Wing from SHAKE256,
   ML-KEM-768, X25519 and SHA3-256 apart, and got the same public key and the
   same secret as Node. So the combiner takes in the X25519 ciphertext and
   public key, and not the ML-KEM ones. No document was looked up. The format
   names none (finding 1).

2. **(R)** Is that definition final? If a later Node can give another key
   for the same `raw-seed`, or another secret for the same ciphertext, every
   published post stops opening. Say what pins it beyond the fixture in
   `test/formats/1/`.

   **First pass.** Not shown. **Needs a person who knows cryptography.** The
   parts are standards: FIPS 203, RFC 7748 and FIPS 202. Whether the way they
   are put together is final was not looked up. Only the fixture pins it:
   `test/formats.test.ts` fails when the seed is made another way. Nothing
   pins which keys and ciphertexts Node refuses, and `mise.toml` pins only the
   major version of Node.

3. Does `importKey("raw-public")` reject an ML-KEM key that fails the modulus
   check in FIPS 203, and an X25519 key of low order? If not, what does a slot
   sealed to such a key give away? Show that it is at most what the key's
   owner could give away anyway.

   **First pass.** Partly. An ML-KEM key with a coefficient of 4,095 is
   refused, and so is a key of the wrong length. An X25519 key of low order is
   imported, and then `encapsulateBits` refuses it, so `isUsable` says no and
   nothing is sealed to it. An ML-KEM half of zeros with a good X25519 half is
   accepted, and anyone can work out its ML-KEM secret from the ciphertext, so
   that slot rests on X25519 alone (finding 3). A slot holds the content key
   of one version of one post, which the key's owner has anyway. That key
   opens the post for everybody, so one weak key weakens the whole post, as a
   reader who leaks it does. A reader can also publish someone else's key as
   their own (finding 4).

4. Decapsulating someone else's slot gives a wrong secret through implicit
   rejection, and no error. Confirm that for both halves, and that `open`
   never stops early on an error from a slot that is not the reader's.

   **First pass.** Yes for the ML-KEM half: changed by one bit, random or all
   ones, it gives a wrong secret and no error. Yes for the X25519 half too,
   except one of low order, for which `decapsulateBits` throws. `openParts`
   goes on to the next slot in both cases. Without its `catch`,
   `test/private.test.ts` fails. The format does not say that a slot that
   makes decapsulation fail is nobody's (finding 2).

#### Deriving keys

5. **(R)** The Ed25519 key and the encryption key come from one 32-byte
   secret: one uses it as is, the other through HKDF-SHA-256 with an empty
   salt and `nntp2 encrypt 1`. Is that sound? Is a 32-byte HKDF output a sound
   `raw-seed`?

   **First pass.** **Needs a person who knows cryptography.** What is done is
   what the format says: HKDF worked out by hand as in RFC 5869 gives a seed
   whose key is the one that `encryptionOf` gives. The secret goes through
   SHA-512 for Ed25519, and through HMAC-SHA-256 and then SHAKE256 for the
   encryption key. The first pass knows no published construction that is
   exactly this. It saw no reason against an HKDF output as `raw-seed`, which
   is not a proof.

6. The info of a slot's key is a label and then the SHA-256 of `itemKey`, the
   1,120 bytes and the reader's key, joined with no lengths. The info of the
   post key is a label and `itemKey`, with no separator. Show that no two
   different inputs give the same bytes, from the grammar of
   `<public key>/<contentid>/<version>`.

   **First pass.** Yes. In the slot's hash the last two parts are always 1,120
   and 1,216 bytes, so the rest is `itemKey`, whatever it holds, and the info
   is always a label of 20 bytes and a hash of 32. In the post key's info
   everything after the 20 bytes of the label is `itemKey`. `parseRef` gives
   each item one spelling: a test tried `01`, `1e3`, `+1`, a space, a `/` at
   the end, capitals and a number that is too large, and all are refused. For
   every input it is this argument, and not a test.

7. The labels end in a number with nothing after it, and the post key's label
   is joined to `itemKey` with nothing between them: `nntp2 private post 1`
   then `<public key>/...`. So a later label `nntp2 private post 10` with one
   `itemKey` gives the same bytes as `nntp2 private post 1` with `0` and that
   `itemKey`. Show that the grammar of `itemKey`, whose first `/` comes after
   exactly 64 characters, rules this out, and do the same for the slot's
   label, the commitment's and `nntp2 encrypt 1`. If it does not, or if
   relying on the grammar is fragile, a fix changes bytes, and "Findings" says
   what that takes.

   **First pass.** Yes, the grammar rules it out. The first `/` of an
   `itemKey` is after 64 characters, and with a `0` in front it is after 65.
   After the slot's and the commitment's labels comes a fixed number of bytes,
   so a longer label gives a longer input. After `nntp2 encrypt 1` comes
   nothing, so a later label is another info. It is fragile for the post key,
   which rests on a public key being exactly 64 characters, and no rule says
   so (findings 6 and 7). The first pass would change no bytes, and would add
   a rule to the keys-and-encryption skill: a new label is never an older one
   with more after it, and what follows a label has a fixed length or a
   separator.

8. **(R)** Does putting the ciphertext and the reader's key into the slot's
   key fill whatever binding the KEM leaves out?

   **First pass.** **Needs a person who knows cryptography.** The info of the
   slot's key takes in a hash of `itemKey`, the 1,120 bytes and the reader's
   1,216 bytes, and the reader uses their own key there, and not what the
   author sealed to. The first pass knows no published construction that this
   copies. With the 1,120 bytes or the reader's key taken out, only
   `test/formats.test.ts` fails (finding 5).

#### AES-GCM with a nonce of zeros

9. List every AES key that is made, and show that each encrypts exactly one
   text: each slot's key, each post key, and the post key after `again`. Cover
   one reader named twice, the author named in `to`, `again` run twice on one
   post, and two seals at once.

   **First pass.** Yes, as long as `getRandomValues` and `encapsulateBits`
   give new bytes each time. A slot's key comes from one encapsulation, and
   encrypts the content key. The post key comes from a new content key and a
   new salt, and encrypts the padded text. After `again` it has a new salt.
   `checkReaders` refuses a reader named twice and the author in `to`, and
   below it `seal` still makes a slot key for each. Tests ran one reader given
   twice, `again` four times, two of them with one text, and sixteen seals at
   once. The slots of the one reader all differed, each `again` had a new salt
   and another sealed text, and the sixteen shared no slot, salt or
   commitment. With the old salt kept in `again`, `test/private.test.ts`
   fails. The callers of `sealFile` were not read.

10. **(R)** Sealing again keeps the content key and the slots, and makes a new
    salt. Both versions stay in the history. Is anything learned from two files
    with the same `commit` and slots, and different salts and texts? Is the salt
    sound as HKDF's salt, and not in its info?

    **First pass.** **Needs a person who knows cryptography.** An onlooker
    learns that both files have one content key and the same readers, so that
    the second is an upgrade and not an edit, and whether the padded size
    changed. A reader learns nothing new. RFC 5869 allows a public salt. Here
    the author chooses it, and it is the key of an HMAC over the content key:
    whether that is sound is for a person, and so is a salt of 32 zero bytes,
    which HMAC takes as the empty one.

#### Every reader sees the same post

11. **(R)** AES-GCM does not commit to its key. The argument that `commit`
    still makes every reader see the same post: `commit` fixes the content
    key; the content key, the salt and `itemKey` fix the post key; and under
    one key, a ciphertext opens to one text. Check it, and try to break it
    with slots that give two content keys.

    **First pass.** **Needs a person who knows cryptography.** The argument
    holds as far as code can show, and the first pass did not break it. With
    two content keys in the slots, the reader whose key matches `commit`
    reads, and the other gets `InvalidFile`. With two slots for one reader,
    the first that opens decides, for every reader of that file alike. Without
    the `commit` check `test/private.test.ts` fails, but only by the words of
    an error. Nobody made a `sealed` that opens under two keys, so no test
    shows two readers two texts (finding 9).

12. Is SHA-256 of a label and a random 32-byte key a sound commitment here?
    Can a slot that does not match `commit` hide the post from one reader
    while others read it, and is the error that reader sees right?

    **First pass.** Binding: yes, if SHA-256 has no collisions, since the
    input is always 22 bytes of label and 32 of key. Whether one key may go
    into plain SHA-256 here and into HKDF for the post key **needs a person
    who knows cryptography**. A slot can hide the post from one reader in two
    ways, and tests show both. One with another content key gives that reader
    an error that says the readers were not all given the same key, which is
    right. One of random bytes gives them nothing, as if the post were not for
    them, and nothing can catch it.

#### Who wrote it

13. The inner post is not signed. The outer signature covers the whole body,
    and `itemKey` binds it to the author, the id and the version. Show that a
    reader cannot publish the bytes in an item of their own, or under another
    id or version, that opens for anyone.

    **First pass.** Yes. The bytes as they are do not open under another
    author, id or version: `test/private.test.ts` shows it, and fails without
    `itemKey` in the slot's key. A reader can make new slots for another item
    with the content key, and the text still does not open. They can seal the
    text again as their own post, which nothing promises to stop. In the same
    item, a reader can make a body with another text that opens for everyone,
    and only the outer signature stops it (finding 15). `readItem` checks that
    signature before it opens anything. `readSigned` itself was not reviewed.

14. A reader who publishes the content key proves to everyone what the author
    wrote, because the signature covers the ciphertext. Say so in the format
    and the README as "no deniability", if they do not yet.

    **First pass.** Yes, a reader can prove it, and neither the format nor the
    README says so (finding 8). A test opened a post with the content key
    alone and no private key. The signature covers those bytes, and `commit`
    fits only one key. The reader gives away that post and not their secret.

15. Show that `count` and the `to` headers catch an author who adds a reader
    without naming them, and that nothing can catch one who names one person
    and gives the slot to another. Check that the app says "says this is
    for", and never more.

    **First pass.** Yes to both. An added slot makes `count` one more than the
    `to` headers allow, and whoever opens the item refuses it.
    `test/private.test.ts` shows one more and one fewer, and fails without the
    check. `count` counts slots and not people: tests gave a named reader a
    slot of rubbish, and gave a slot to a stranger in place of the reader who
    was named, and nothing caught either. `whoCanRead` says "says this is for"
    about someone else's post, and "You sent this to" or "Only you can read
    this" about the user's own. No other wording was found, but
    `app/web/Thread.tsx` and `src/cli.ts` were not read whole.

#### What it gives away

16. **(R)** Does a slot say whose it is? The plan promises "not who". Answer
    for the ML-KEM ciphertext, the X25519 share, and the slot's 48 bytes.

    **First pass.** **Needs a person who knows cryptography.** No test can
    settle it. Whether an ML-KEM ciphertext hides the key it was made for is
    what papers on Kyber call anonymity, and someone has to say whether they
    hold for ML-KEM and for this hybrid. The X25519 share is made without the
    reader's key. The 48 bytes rest on HKDF behaving as a random function. The
    reader's key is not in the file, as `test/private.test.ts` shows.

17. Is the author's slot told apart from the others by place, after `again`,
    or in any other way? `shuffled` sorts by random keys.

    **First pass.** Not by place. In 150 posts with three slots, the author's
    was first 50 times, second 57 and third 43. `again` keeps the slots byte
    for byte, so it says nothing new about place. The author's slot is made by
    the same lines as every other. A `count` of 1 says that the only slot is
    the author's, which is "how many can read it", as promised. That sorting
    by random keys is a sound shuffle **needs a person who knows
    cryptography** to confirm. The test for it uses only two slots (finding
    12).

18. Padding is checked only for its length, and the zeros after the text are
    not checked. Is anything relying on one sealed text having one form? The
    cache in `openContent` keys by the hash of the file.

    **First pass.** Nothing was found that does. The cache in `openContent`
    goes by the hash of the whole signed file, and a test fails when it goes
    by the item instead. Only the author can choose the padding, and `again`
    pads anew. A reader takes any power of two from 1,024, and the format says
    the next one (finding 11). Trust marks on a private item were not looked
    at.

#### The code

19. Bounds in `partsOf` and `unpad`: a `count` of 0 and of 255, a body cut
    short at each part, a length that points past the end, a `DataView` on a
    slice with an offset.

    **First pass.** Bad input is refused with `InvalidFile` in every case that
    was tried, and one valid post is slow. A `count` of 0 is refused, and a
    post with 255 real slots opens, both in `test/private.test.ts`. A test cut
    a post with two slots at the edge of each part and every 61 bytes, and
    tried every other value of `count`: all 329 gave `InvalidFile` or nothing,
    and no other error. A length that points past the end is refused. `unpad`
    uses the offset of its slice, and `open` works on a view into a larger
    buffer. `readTree` catches the error of each item, so the feed goes on. A
    body with 255 slots of rubbish is someone else's, as it should be, and
    takes 255 decapsulations to say so: about 109 ms of processor time, for
    each follower who is not a reader, at every start of the app (finding 14).
    Four guards can be dropped and no test notices (finding 10).

20. The private key stays a `CryptoKey` that cannot be extracted, and never
    reaches the browser. Follow `encryptionOf` and `Encryption` to every use.

    **First pass.** Yes, as far as it was followed. The key is imported as not
    extractable, only for `decapsulateBits`. `exportKey` refuses it in five
    formats, and `test/memory.test.ts` fails when it is made extractable.
    `privateKey` is used in one place, in `openParts`. `encryptionOf` is
    called only in `src/verbs/`, `src/own/` and `src/connections.ts`. By
    `grep`, `app/api.ts`, `app/server.ts` and `app/types.ts` name neither, and
    `app/web/` uses only the public half. The verbs were not read one by one,
    and no test watches what the server answers.

21. No error, log, response or file holds opened text, a content key or a
    shared secret. Follow each `throw` in `seal.ts` and `private.ts`.

    **First pass.** No for opened text, and yes for the two keys as far as
    they were followed. `src/seal.ts` and `src/private.ts` write no log, and
    each `throw` in them holds fixed words, the name of a header or of a kind,
    or a number. The content key and the shared secret stay in memory, in
    local variables and in the `again` of an opened item, which the cache in
    `openContent` keeps. Opened text does reach an error. When the inner item
    is malformed, `parseContent` in `src/signed.ts` quotes the bad header
    line, and `src/item.ts` quotes a bad `ref`. `readTree` puts the message in
    the tree's problems, which `nntp2 verify` prints. Only a reader of the
    post sees it, and it is never the body. The user decided not to change the
    messages (finding 13). `forward`, `src/changesets/` and the rules of each
    `type` were not followed. A `grep` for messages that hold a value found no
    third place.

22. All randomness comes from `crypto.getRandomValues` or `encapsulateBits`.

    **First pass.** Yes. In `src/seal.ts` the order of the slots, the salt,
    the content key and the file key come from `crypto.getRandomValues`, and
    the rest from `encapsulateBits`. No function takes one from its caller.
    Elsewhere in `src/`, other randomness makes a wait or a name, and no key.
    With a content key of zeros, `test/private.test.ts` fails. No test can
    show "all", and what Node does inside `encapsulateBits` was not looked at.

### What the reviewer gets

1. The threat model, and these questions with the first pass's answers.
2. "Private items" and "Encryption keys" in `docs/format.md`, and the Design
   of the private-posts plan.
3. `src/seal.ts` and `src/private.ts`, which hold all the cryptography in
   about 400 lines, and the fixture in `test/formats/1/`.
4. A second implementation of `open`, written from the format alone, that
   opens the fixture. It shows that the format says enough to build a reader,
   and that the code follows it byte for byte. Use another implementation of
   the hybrid KEM if one can be had, and Node's if not; write everything above
   the KEM again either way. Keep it out of `main`, in `scripts/` only if
   it stays useful.

### Findings

1. They follow "The report" in the adversarial-review skill. A fault that
   lets a stranger, a reader or an author read or change what they should not
   is high.
2. The repository is public, and the code is on `main`. A finding that
   someone could use against a user gets `Hold: until fixed`, as the
   [plans skill](../../../.claude/skills/plans/SKILL.md) says, and goes to the
   user directly.
3. A fix that changes bytes is a new `type` or new label numbers, because
   private posts may already be published in the old ones. Readers keep
   opening the old ones; tools write only the new. The fixture for the old
   bytes stays, and a new one is added.

## Steps

Step 1 is done. Steps 3, 4, 5 and 7 are done for the first pass. Steps 2, 6
and 8 to 10 are not done.

1. Say in the README, where private posts are described, that their
   cryptography has not been reviewed yet, and that a fault found later cannot
   be fixed in a post that was already published. Take it out in the last
   step. **Done on 2026-12-28**, at the end of the list of what "private" does
   not do, under "Private posts" in the README.
2. Write the threat model into the packet, and settle the questions with the
   user: which to add or drop.
3. First pass, in fresh sessions with no part in writing private posts: one for
   the key exchange and deriving keys (1 to 7), one for AES-GCM, the commitment
   and authorship (8 to 14), one for what it gives away and the code (15 to
   21). Each writes its answers and the tests that show them.
   **Done on 2026-12-28.** The third session answered 22 too. The answers are
   under "Questions". The tests are not in this repository.
4. A fourth session tries to prove each finding wrong, and drops those that
   fall. **Done on 2026-12-28.** 18 findings stand, 14 of them low and 4 notes.
   The state of each, fixed or open, is in the
   [record](../../reviews/crypto/2026-12-28-private-posts-first-pass.md).
5. Break the checks on purpose, one at a time, and run the tests: drop the
   `commit` check, the additional data of `sealed`, `itemKey` from either
   info, the new salt in `again`, the `count` check, the check for a `to`
   given twice, the check for headers that belong outside, and `shuffled`.
   Each break that no test notices is a finding. Undo each.
   **Done on 2026-12-28.** Tests notice each of these, `itemKey` in the post
   key only by chance (finding 16). The record lists them with the others that
   were tried.
6. Write the second implementation of `open`, and open the fixture with it.
   **Left for later**, by the user on 2026-12-28: whoever makes the packet of
   step 8 writes it then, from the format as it is at that time.
7. Give the user the findings, the worst first, and agree on what to fix.
   Fix each on a branch of its own with a test that fails without it.
   **Done on 2026-12-28** for the first pass. The
   [record](../../reviews/crypto/2026-12-28-private-posts-first-pass.md) has
   the state of each finding.
8. Send the packet to the reviewer the user chose. Record their answers.
9. Fix what they find, as in step 7.
10. Write the result here, and mark steps 1 and 10 of the private-posts plan
   as done in its "Result".

## Tests

1. Every question ends with a test or a reason why none can be written, such
   as one about a primitive.
2. Each break in step 4 makes a test fail.
3. These are tests in `test/private.test.ts`, if they are not already: a
   copy of the body in an item signed by another author, under another id and
   under another version, opens for nobody; two slots with different content
   keys are refused; `again` twice gives two salts and two texts that each
   open; a `count` of 0 or 255 and a body cut short at each part throw
   `InvalidFile` and never stop the feed; an `encrypt` key of 1,216 zero bytes
   is ignored.
4. The second implementation opens the fixture to the same text.

## Docs and skills

1. `docs/format.md`: name the hybrid KEM's document and version, and add
   whatever the answers change.
2. README and format: "no deniability" if question 14 says so.
3. keys-and-encryption skill: a rule for each finding that could be made
   again, such as one about which inputs go in an HKDF info.
4. The adversarial-review skill: the questions on nonces, binding and
   commitment, as a heading for any later change to `src/seal.ts`.

## Done when

Every question has an answer and a reason, the reviewer the user chose has
answered those marked **(R)**, no high or medium finding is open, the second
implementation opens the fixture, and `npm run check` passes.
