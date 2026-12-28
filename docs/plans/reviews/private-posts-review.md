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

#### The key exchange

1. **(R)** Which construction is `MLKEM768-X25519` in WebCrypto in Node
   26.14: X-Wing, or the combiner in the CFRG drafts for hybrid KEMs? Does
   its combiner take in the X25519 ciphertext and public key, so it holds
   while either half holds? Name the document and its version in the format.
2. **(R)** Is that definition final? If a later Node can give another key
   for the same `raw-seed`, or another secret for the same ciphertext, every
   published post stops opening. Say what pins it beyond the fixture in
   `test/formats/1/`.
3. Does `importKey("raw-public")` reject an ML-KEM key that fails the modulus
   check in FIPS 203, and an X25519 key of low order? If not, what does a slot
   sealed to such a key give away? Show that it is at most what the key's
   owner could give away anyway.
4. Decapsulating someone else's slot gives a wrong secret through implicit
   rejection, and no error. Confirm that for both halves, and that `open`
   never stops early on an error from a slot that is not the reader's.

#### Deriving keys

5. **(R)** The Ed25519 key and the encryption key come from one 32-byte
   secret: one uses it as is, the other through HKDF-SHA-256 with an empty
   salt and `nntp2 encrypt 1`. Is that sound? Is a 32-byte HKDF output a sound
   `raw-seed`?
6. The info of a slot's key is a label and then the SHA-256 of `itemKey`, the
   1,120 bytes and the reader's key, joined with no lengths. The info of the
   post key is a label and `itemKey`, with no separator. Show that no two
   different inputs give the same bytes, from the grammar of
   `<public key>/<contentid>/<version>`.
7. The labels end in a number with nothing after it, and the post key's label
   is joined to `itemKey` with nothing between them: `nntp2 private post 1`
   then `<public key>/...`. So a later label `nntp2 private post 10` with one
   `itemKey` gives the same bytes as `nntp2 private post 1` with `0` and that
   `itemKey`. Show that the grammar of `itemKey`, whose first `/` comes after
   exactly 64 characters, rules this out, and do the same for the slot's
   label, the commitment's and `nntp2 encrypt 1`. If it does not, or if
   relying on the grammar is fragile, a fix changes bytes, and "Findings" says
   what that takes.
8. **(R)** Does putting the ciphertext and the reader's key into the slot's
   key fill whatever binding the KEM leaves out?

#### AES-GCM with a nonce of zeros

9. List every AES key that is made, and show that each encrypts exactly one
   text: each slot's key, each post key, and the post key after `again`. Cover
   one reader named twice, the author named in `to`, `again` run twice on one
   post, and two seals at once.
10. **(R)** Sealing again keeps the content key and the slots, and makes a new
    salt. Both versions stay in the history. Is anything learned from two files
    with the same `commit` and slots, and different salts and texts? Is the salt
    sound as HKDF's salt, and not in its info?

#### Every reader sees the same post

11. **(R)** AES-GCM does not commit to its key. The argument that `commit`
    still makes every reader see the same post: `commit` fixes the content
    key; the content key, the salt and `itemKey` fix the post key; and under
    one key, a ciphertext opens to one text. Check it, and try to break it
    with slots that give two content keys.
12. Is SHA-256 of a label and a random 32-byte key a sound commitment here?
    Can a slot that does not match `commit` hide the post from one reader
    while others read it, and is the error that reader sees right?

#### Who wrote it

13. The inner post is not signed. The outer signature covers the whole body,
    and `itemKey` binds it to the author, the id and the version. Show that a
    reader cannot publish the bytes in an item of their own, or under another
    id or version, that opens for anyone.
14. A reader who publishes the content key proves to everyone what the author
    wrote, because the signature covers the ciphertext. Say so in the format
    and the README as "no deniability", if they do not yet.
15. Show that `count` and the `to` headers catch an author who adds a reader
    without naming them, and that nothing can catch one who names one person
    and gives the slot to another. Check that the app says "says this is
    for", and never more.

#### What it gives away

16. **(R)** Does a slot say whose it is? The plan promises "not who". Answer
    for the ML-KEM ciphertext, the X25519 share, and the slot's 48 bytes.
17. Is the author's slot told apart from the others by place, after `again`,
    or in any other way? `shuffled` sorts by random keys.
18. Padding is checked only for its length, and the zeros after the text are
    not checked. Is anything relying on one sealed text having one form? The
    cache in `openContent` keys by the hash of the file.

#### The code

19. Bounds in `partsOf` and `unpad`: a `count` of 0 and of 255, a body cut
    short at each part, a length that points past the end, a `DataView` on a
    slice with an offset.
20. The private key stays a `CryptoKey` that cannot be extracted, and never
    reaches the browser. Follow `encryptionOf` and `Encryption` to every use.
21. No error, log, response or file holds opened text, a content key or a
    shared secret. Follow each `throw` in `seal.ts` and `private.ts`.
22. All randomness comes from `crypto.getRandomValues` or `encapsulateBits`.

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

1. Say in the README, where private posts are described, that their
   cryptography has not been reviewed yet, and that a fault found later cannot
   be fixed in a post that was already published. Take it out in the last
   step.
2. Write the threat model into the packet, and settle the questions with the
   user: which to add or drop.
3. First pass, in fresh sessions with no part in writing private posts: one for
   the key exchange and deriving keys (1 to 7), one for AES-GCM, the commitment
   and authorship (8 to 14), one for what it gives away and the code (15 to
   21). Each writes its answers and the tests that show them.
4. A fourth session tries to prove each finding wrong, and drops those that
   fall.
5. Break the checks on purpose, one at a time, and run the tests: drop the
   `commit` check, the additional data of `sealed`, `itemKey` from either
   info, the new salt in `again`, the `count` check, the check for a `to`
   given twice, the check for headers that belong outside, and `shuffled`.
   Each break that no test notices is a finding. Undo each.
6. Write the second implementation of `open`, and open the fixture with it.
7. Give the user the findings, the worst first, and agree on what to fix.
   Fix each on a branch of its own with a test that fails without it.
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
