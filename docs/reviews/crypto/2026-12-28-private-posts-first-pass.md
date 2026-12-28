# Private posts, first pass

This is the first pass of the
[review of private posts](../../plans/reviews/private-posts-review.md), its
steps 3 to 5. Three sessions answered its 22 questions and broke the checks,
and a fourth tried to prove each finding wrong. Only what stands after the
fourth is here, at the level that it gave. A person who knows cryptography has
not looked yet.

## Scope

### What was reviewed

Files as they are at commit `b56e9dfd76c54b0b1fe0641dc011783c6323bb8c`. No diff
and no pull request.

### Files read

| File | What was read in it |
|------|---------------------|
| `src/seal.ts` | All of it: `encryptionOf`, `deriveEncryption`, `encapsulate`, `isUsable`, `sha256`, `aesKey`, `slotKey`, `postKey`, `commitTo`, `encrypt`, `decrypt`, `paddedSize`, `pad`, `unpad`, `shuffled`, `sealAfter`, `sealTo`, `seal`, `partsOf`, `cut`, `open`, `openParts`. Also `memoryKey`, `sealMemory`, `memoryParts`, `openMemory`, `keyOfFile`, `commitToFile`, `sealFile` and `openFile`, for their labels, keys and randomness only |
| `src/private.ts` | All of it: `isSealed`, `audienceOf`, `sealContent`, `innerBytes`, `checkReaders`, `checkSealed`, `openContent`, `openNow`, `contentOf` |
| `src/keys.ts` | All of it: `toHex`, `fromHex`, `concat`, `PUBLIC_KEY`, `loadIdentity`, `newIdentity`, `verify` |
| `src/ref.ts` | `ID`, `VERSION`, `parseRef`, `formatRef` |
| `src/signed.ts` | Parts only: lines 105 to 120 of `parseContent`, line 141 in `one`, and lines 168 to 184, where `readSigned` verifies before it gives the author. Not reviewed as a whole |
| `src/item.ts` | Parts only: `readOne`, the end of `readItem`, the start of `filesOf`, and lines 565 to 578, which read each `ref` |
| `src/tree.ts` | Parts only: `readTree` and `problem` |
| `src/copies.ts` | Part of `readCopy` |
| `src/privacy.ts` | `readerNames`, `whoCanRead`, `ONLY_YOU` |
| `src/own/upgrade.ts` | Lines 40 to 64, where `again` is called |
| `src/cli.ts`, `app/web/Thread.tsx` | The line in each that calls `whoCanRead`, and in `src/cli.ts` the line that prints a tree's problems |
| `src/profile.ts` | The lines on `encrypt` that a `grep` gave |
| `docs/format.md` | "Private items" and "Encryption keys" |
| `README.md` | Lines 600 to 622, and by `grep` for deniability and for "reviewed" |
| `test/private.test.ts` | Lines 1 to 396 |
| `test/memory.test.ts` | Lines 86 to 95, 136 to 150 and 183 to 192 |
| `test/formats.test.ts`, `test/privateposts.test.ts`, `test/sealedfile.test.ts` | The names of the tests |

By `grep` only: every use of `HKDF`, `encryptionOf`, `privateKey`, `encryptKey`
and `secret` in `src/` and `app/`, every source of randomness in `src/`, `app/`
and `scripts/`, every `InvalidFile` in `src/` whose message holds a value, and
every use of `problems` in `src/` and `app/`.

### What was left out

1. `src/own/keyfile.ts`: not read. None of the 22 questions is about the key
   file.
2. `src/signed.ts` as a whole, and "Signed files" and "Verifying" in the
   format: not reviewed, for time. The answers to 13 and 14 rest on
   `readSigned`.
3. `src/profile.ts` but for the lines above, and `src/own/profile.ts`: not read.
   That a profile with an unusable key keeps the rest was not checked.
4. `src/image.ts` and the callers of `sealFile`: not read. Sealed files and the
   private memory are not in the 22 questions.
5. `src/changesets/`, the rules of each `type`, and the rest of
   `src/own/upgrade.ts`: not read. So opened text was not followed through an
   upgrade, or through the rules of its `type`.
6. Each verb in `src/verbs/`, and `app/`: seen by `grep` and not read one by
   one, for time.
7. The wording on the site, and trust marks on private items: not looked at.
8. No document was looked up on the network. What is said about X-Wing and the
   papers is from memory, and X-Wing was checked against what Node does. The
   known-answer vectors of its draft were not run.
9. The fourth session judged the findings only. It did not check an answer that
   led to no finding, or run again a break that a test had noticed.
10. Whether the text of a tree's problem reaches a file: followed by `grep`
    only. `src/verbs/feed.ts`, where a stand-in takes a problem's text, was not
    read.
11. What finding 14 costs on a feed with many such posts, or on a machine that
    is not busy: not measured.
12. The whole test suite, `npm run check` and the walkthrough were not run.

### Full or quick

Full, for the 22 questions of the review: all are answered there. Of the nine
questions of the [crypto-review skill](../../../.claude/skills/crypto-review/SKILL.md):

1. Question 1, signatures, was skipped by every session: two left it to
   another, and one did not read `readSigned`. No session has answered it.
2. Questions 2 to 9 are answered as far as the 22 questions reach, under "The
   answers".

### Checks broken

Each was broken alone and undone. "Noticed" means that the test file failed.
The names are short for `test/<name>.test.ts`.

| Check | Break | Noticed by | Not noticed by |
|-------|-------|------------|----------------|
| `slotKey` | `itemKey` out of the hash | private, formats | |
| `slotKey` | The 1,120 bytes out of the hash | formats | **private**, privateposts, signing, profile |
| `slotKey` | The reader's key out of the hash | formats | **private**, privateposts, signing, profile |
| `postKey` | `itemKey` out of the info | formats, and private only by tests about other things | |
| `encapsulate` | The `ENCRYPT_KEY` pattern dropped | | **private, profile, formats, privateposts, signing** |
| `openParts` | The `catch` after `decapsulateBits` dropped | private | |
| `openParts` | The `commit` check dropped | private, by the words of an error | |
| `openParts` | The `commit` check moved after `sealed` is decrypted | private, by the words of an error | |
| `sealAfter`, `openParts` | No additional data for `sealed` | private | |
| `again` | The old salt kept | private | |
| `sealTo` | A content key of zeros | private | |
| `deriveEncryption` | `nntp2 encrypt 1` made `nntp2 encrypt 2` | formats | |
| `deriveEncryption` | A salt of one byte | formats | |
| `deriveEncryption` | The private key made extractable | memory | |
| Labels | `nntp2 private post 1` made `nntp2 private post 10` | formats | |
| Labels | `nntp2 private slot 1` made `nntp2 private slot 10` | formats | |
| Labels | `nntp2 private commit 1` made `nntp2 private commit 10` | formats | |
| Labels | The memory's slot label made the item's | memory | |
| `shuffled` | The items as they came | private | |
| `shuffled` | The items reversed | private | |
| `partsOf` | `count === 0` dropped | private | |
| `partsOf` | "is cut short" dropped | | **private, formats, privateposts, signing, profile** |
| `partsOf` | The power of two dropped | private | |
| `unpad` | The bound dropped | private | |
| `unpad` | `padded.byteOffset` taken out | | **private, formats, privateposts, signing, profile** |
| `unpad` | The guard for fewer than 4 bytes dropped | | **private, formats, privateposts, signing, profile** |
| `seal` | The check for 1 to 255 keys dropped | | **private, formats, privateposts, signing, profile** |
| `contentOf` | The `count` check dropped, made `<`, and made `>` | private, all three | |
| `contentOf` | The check for `author`, `id`, `version` and `created` inside dropped | private | |
| `contentOf` | `created` taken out of `OUTSIDE` | private | |
| `contentOf` | "is sealed in another" dropped | private | |
| `contentOf` | The check of the inner `nntp2` dropped | private | |
| `checkReaders` | The check for a `to` given twice dropped | private | |
| `checkReaders` | The check for a `to` that names the author dropped | private | |
| `checkReaders` | The check for a bad `to` dropped | private | |
| `checkReaders` | The most `to` headers dropped | private, by the writer's test only | |
| `checkSealed` | The check for `title`, `ref` and `file` outside dropped | private | |
| `checkSealed` | `file` taken out of that list | private | |
| `openContent` | The cache keyed by the item, not the hash of the file | private | |
| `readTree` | A bad item throws and is not listed | privateposts | |
| `PUBLIC_KEY` in `src/keys.ts` | 64 or 65 characters | | **ref, signing, private, formats, privateposts, profile** |
| `VERSION` in `src/ref.ts` | A leading zero allowed | ref | |

Nothing was broken in `src/signed.ts`. A break that is noticed was run against
the files named here and no others.

### Date, model and limit

2026-12-28. `claude-fable-5-2`, in four sessions, with a limit of 30 minutes
each. Node 26.15.1.

## The answers

The answers to the 22 questions are in the
[review](../../plans/reviews/private-posts-review.md), each under its question
as "First pass". This is where they answer the questions of the crypto-review
skill:

1. **Signatures.** Skipped. See "Full or quick".
2. **Keys.** 5, 6 and 7.
3. **Encryption.** 9, 11 and 12.
4. **Randomness.** 9 and 22.
5. **Other people's keys.** 3 and 4.
6. **Bad input.** 4 and 19.
7. **The secret.** 5, 20 and 21.
8. **What shows.** 10, 16, 17 and 18.
9. **For good.** 2. `test/formats/1/` pins the labels, the salt of the seed and
   both infos: `test/formats.test.ts` fails when any of them changes.

## Findings

18 findings stand: none high, none medium, 14 low and 4 notes. A note is not a
fault: it is something to know or to do. Each has its state: 12 are fixed, 1
is fixed in part, and 5 are open.

### Low

1. **The format names no document for `MLKEM768-X25519`.** Fixed in #236. Rule 1
   of "Encryption keys" in `docs/format.md` gives only the name that WebCrypto
   uses, so someone who writes a second reader has nothing else to go by. What
   Node does is what X-Wing does.
2. **The format does not say what a slot is that makes decapsulation fail.**
   Fixed in #236. Node refuses an X25519 half of low order. Rule 1 of "Rules for
   readers" says that someone else's slot gives a key that decrypts nothing,
   and this is not that. Another implementation could open a slot that this
   one skips, so one program would show an item and another leave it out. The
   format should say that such a slot is nobody's. For an encryption key, rule
   3 of "Encryption keys" already covers it.
3. **`isUsable` says yes to two kinds of odd key.** Open, in
   [odd-encryption-keys-usable](../../issues/open/odd-encryption-keys-usable.md).
   What to refuse waits for the person who knows cryptography. Only a key's
   owner can publish either.
   1. An ML-KEM half of 1,184 zero bytes with a good X25519 half. The ML-KEM
      secret can be read from the ciphertext alone, 20 times of 20, so the slot
      rests on X25519. The owner could give the post away in any case. A key of
      1,216 zero bytes is refused only for its X25519 half.
   2. A key spelled another way, with the top bit of its last byte set. The
      owner of the real key cannot open what is sealed to it, and the author is
      told that they can.
4. **A reader who publishes someone else's encryption key sends their posts to
   that person.** Fixed in #236. If Brian publishes Phil's key as his own, a
   post for Brian opens for Phil, who is not named in `to`, and not for Brian.
   Rule 3 of "Rules for readers" in the format, and the keys-and-encryption
   skill, say only that an author can do this.
5. **Two inputs of a slot's key have no test but the fixture.** Fixed in #238.
   Without the 1,120 bytes or the reader's key in the hash, only
   `test/formats.test.ts` fails, and it does not say which promise went.
6. **The post key's info joins a label and the item key with nothing between.**
   Fixed in #236. The grammar of the item key keeps it apart from a later label,
   and nothing written says so. Proposed for the keys-and-encryption skill: a
   new label is never an older one with more after it, and what follows a label
   in an info has a fixed length or a separator.
7. **The `ENCRYPT_KEY` pattern in `encapsulate` and the length of `PUBLIC_KEY`
   have no test.** Fixed in #238. Something else refuses the same inputs
   today: `importKey` for the first, and `fromHex` for the second.
8. **No document says that there is no deniability.** Fixed in #236. A reader
   who publishes the content key proves what the author wrote. The format and
   "What private does not do" in the README should say so.
9. **No test has a private item whose `sealed` opens under two keys.** Open, in
   the stub
   [sealed-text-two-keys-test](../../plans/todo/sealed-text-two-keys-test.md).
   The test of the `commit` check has a second reader who fails with or without
   it, and only the words of the error differ. A sealed file has such a fixture.
   This is the nearest of the low findings to medium.
10. **Four guards can be dropped and no test notices.** Two fixed in #238. The
    two in `unpad` have no test: nothing reaches them. The code is right in
    each: "is cut short" in `partsOf`, `padded.byteOffset` and the guard for
    fewer than 4 bytes in `unpad`, and the check for 1 to 255 keys in `seal`.
    Another check or the callers cover each today.
11. **A reader takes more padding than the format says.** Fixed in #236. The
    format says zeros up to the next power of two, and `partsOf` takes any power
    of two from 1,024. Either the format should say what a reader takes, or the
    reader should refuse more.
12. **The test for `shuffled` uses two slots.** Fixed in #238. A shuffle that
    only ever swaps the first two would pass it.
13. **Opened text is quoted in an error message.** Open, in
    [opened-text-in-errors](../../issues/open/opened-text-in-errors.md). When
    the inner item is malformed, `parseContent` in `src/signed.ts` throws `bad
    header line` with the line, and `src/item.ts` throws `bad ref` with the
    value. A test sealed such items and saw both. `readTree` puts the message in
    the tree's problems, and `nntp2 verify` prints them. That breaks rule 9 of
    "Encryption" in the keys-and-encryption skill. The third session gave it
    high, by the rule that a promise that does not hold is high. The fourth gave
    it low:
    1. What shows is one malformed header line or one bad `ref`, which the
       author put where no text belongs. It is never the body, and never a line
       of a post that is well formed.
    2. Only someone who can open the post gets the message, and they could read
       that line anyway.
    3. The message goes to what `nntp2 verify` prints and to the views. No write
       to a file was found, so rule 4 of "Rules for readers" in the format
       holds as far as it was followed.
    4. High is lost content, the secret, a forgery or someone else's code, and
       this is none of them.
14. **A post with 255 slots costs each follower who is not a reader 255
    decapsulations.** Open, in
    [private-post-slow-for-others](../../issues/open/private-post-slow-for-others.md).
    It took about 109 ms of processor time, once for each such post at every
    start of the app, since `openContent` remembers the answer in memory only.
    The third session gave it medium, from 949 ms by the clock of a busy
    machine. The fourth measured the processor time and gave it low: the author
    has to publish 298 KB for each, the app slows down and does not fail,
    nothing misleads the follower, and they can disconnect.

### Notes

15. **Only the outer signature stops a reader from changing the text.** Fixed in
    #238. A reader holds the content key, and can make a body for the same
    item that opens for everyone. So can anyone who knows the readers'
    encryption keys, with a content key of their own. `open` and `openContent`
    check no signature, and their callers check it first. `src/own/upgrade.ts`
    calls `openContent` itself, after `readItem` on the same bytes. A test could
    pin that order.
16. **`itemKey` in the post key has no test that is about it.** Fixed in #238.
    Without it three tests about other things fail in `test/private.test.ts`,
    because they build the key by hand. The test named for a copy under another
    author, id or version passes.
17. **The README does not say that private posts are not reviewed yet.** Fixed
    in #236. Step 1 of the review asks for it.
18. **The review names Node 26.14, and 26.15.1 is what ran.** Open.
    `mise.toml` pins only the major version.

## The threat model

It was measured against "The threat model" in the
[review](../../plans/reviews/private-posts-review.md), with nobody added:
anyone, who keeps every public repository for good; a reader, who has the
content key; the author in bad faith; and someone with a bad encryption key in
their own profile.

## Needs a person who knows cryptography

The numbers are those of the 22 questions.

1. Question 1: the document and its version, and whether a combiner without the
   ML-KEM ciphertext is enough.
2. Question 2: whether the definition is final.
3. Question 5: one secret for Ed25519 as it is, and for HKDF.
4. Question 8: whether the slot's info fills what the KEM leaves out.
5. Question 10: a salt that the author chooses as the key of HMAC, and a salt of
   zeros.
6. Question 11: the whole argument, and two texts under two keys, which was not
   tried.
7. Question 12: one key in plain SHA-256 and in HKDF.
8. Question 16: all of it.
9. Question 17: whether sorting by random keys is a sound shuffle.
10. Finding 2: whether X-Wing asks for the check of low order that Node makes.
