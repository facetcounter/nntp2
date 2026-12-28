# Cryptography review of pull request #202, private images, round 2

This record was made on 2026-12-28 from the report and the transcript of the
session. The record rule is newer than the review, so "Scope" was put together
afterwards: the files are those the session read, and which functions it read
in each was not kept. Paths in the report are as they were then: `plans/` and
`issues/` are now `docs/plans/` and `docs/issues/`.

## Scope

1. **What was reviewed:** the fix for round 1, as the `git diff` that was not
   yet committed in the worktree `private-images`, on top of
   `b804bde20a2b91abc4e844f4adb7402602eb48bc`. `git diff | shasum` began with
   `0b8c60f7`. It merged in #202.
2. **Files read:** as [round 1](2026-12-27-private-images-202.md), in the same
   session, and the diff. Above all `commitToFile`, `sealFile` and `openFile`
   in `src/seal.ts`, "Sealed files" in `docs/format.md`, and
   `test/sealedfile.test.ts`.
3. **Left out:** what the merge brought in from `main`. `npm run check` and the
   app. Temporary files on Linux and Windows.
4. **Full or quick:** full, for what changed: the nine questions where the
   answer changed.
5. **Checks broken:** 17, one at a time. 15 were noticed. "The breaks" in the
   report lists them.
6. **When and with what:** 2026-12-27, `claude-opus-5-6`, no limit on time.

## Findings and their state

Two findings, both low.

| Finding | Level | State |
|---------|-------|-------|
| 1, no test notices when only part of `commit` is compared | Low | Fixed in #202: `test/sealedfile.test.ts` has a `commit` with only its last byte changed |
| 2, the format does not name the published argument | Low | Fixed in #202: item 4 of "Sealed files" names it |

## The report as written

Reviewed: the uncommitted, unstaged `git diff` in `nntp2-worktrees/private-images`
on top of the staged merge, with HEAD at b804bde. `git diff | shasum` began with
`0b8c60f7` when I started and when I ended. I changed no file there. Experiments
and breaks ran in copies in the session's scratchpad.

### The answer first

**The commitment is sound as built, and the format says the same as the code.**
There is nothing High or Medium. There are two Low findings, and neither
changes a published byte.

| Asked | Answer |
|---|---|
| Is the commitment sound? | Yes. See "Why it holds" |
| Can a file still be made that opens with two keys? | Not without a collision in SHA-256 |
| Is anything now for good that should not be? | No |
| Are findings 1 to 5 of round 1 closed? | Yes, all five |
| Does the two-key test file prove what it claims? | Yes |

### Findings

#### 1. Low. No test notices when only part of `commit` is compared

`src/seal.ts`, `openFile`, and "a file with a wrong commit does not open" in
`test/sealedfile.test.ts`.

1. I made the check compare the first 4 bytes only, and then the first 31. Both
   times `sealedfile`, `private`, `trustmarks`, `formats`, `signing`, `items`,
   `scale` and `privateposts` passed.
2. The code is right today. But with 4 bytes compared, someone could search for
   two keys that agree on them, and the fault from round 1 would be back.
3. The test that changes byte 31 does not catch it. That file also fails to
   decrypt, because `commit` is the additional data. The test with a wrong
   `commit` uses ones that differ from the first byte on.
4. The fix is one more value in the list of wrong ones: the right `commit` with
   only its last byte changed, used as the additional data too. I ran that
   against the code as built, for bytes 0, 4, 30 and 31, and none opened.

#### 2. Low. The format rests on "a published argument" and does not name it

`docs/format.md`, item 4 of "Sealed files", and `commitToFile` in `src/seal.ts`.

1. A reader cannot check the reason for bytes that stay for good.
2. It is section 5.4, "Generic Solution", of Albertini and others, "How to Abuse
   and Fix Authenticated Encryption Without Key Commitment", USENIX Security
   2022. Claim 1 is about the commitment, and Theorem 3 about the encryption.

### Why it holds

1. **One key.** To open with two keys, a file needs one `commit` from both. HKDF
   here is HMAC-SHA-256 twice, over keys of a fixed 32 bytes. So two file keys
   with one `commit` give a collision in SHA-256. That is Claim 1 of the paper.
2. **One picture.** With one key, the encrypted bytes open to one text. The name
   is the hash of the whole file. So the name fixes the picture.
3. **Nothing leaks.** `commit` and the encryption key are two outputs of HKDF
   under two labels. Seeing one says nothing useful about the other, as long as
   HKDF-SHA-256 is a pseudorandom function. The file key is random and used for
   one file, so `commit` links no two files.
4. **`commit` as the additional data** is safe, though it is made from the same
   key: it is independent of the encryption key in the same sense. It adds
   little, as `commit` is compared first anyway. It does no harm.
5. **The labels.** `nntp2 private file commit 1` and `nntp2 private file 1` are
   different and neither begins with the other. HKDF ends each with one more
   byte, and no two infos in `src/seal.ts` can be equal.

How it differs from the paper: the paper's own example makes both values with
SHA-256 of the key and a label, where this uses HKDF. The paper asks for
independent functions that are pseudorandom and collision resistant, with 256
bits for the commitment. HKDF-SHA-256 fits that.

**A correction to round 1.** I wrote that the paper derives the commitment and does
not use a plain SHA-256. Its example does use a plain SHA-256, for both values.
What had no argument was my mix of SHA-256 for one and HKDF for the other. The
form that was chosen avoids that.

### The two-key test file

I checked it with a second program that uses only `node:crypto`.

1. Its name is its hash, and it is 262,192 bytes.
2. AES-GCM accepts it with both keys, with the file's own first 32 bytes as the
   additional data.
3. `commit` is that of the first key only. The first key opens a JPEG of 24 by 16.
   The second is refused.
4. The refusal comes from `commit` and nothing else: without the check, this test
   fails, because the second text begins as a JPEG and has a length that fits.
5. Its limit: the second text is not a picture that displays, and the test says
   only "the start of a JPEG". That is enough, as `openImage` looks no further.
6. The last assertion puts the second key's `commit` in place. That fails on the
   tag, as its comment says, so it does not test the comparison.

### What is now for good

1. The label of `commit`, its 32 bytes at the start, its use as the additional
   data, and sizes of a power of two plus 48. Each is worth keeping.
2. `test/sealed/` pins the file. My second program finds the right `commit`, and
   decrypts it.
3. `test/formats/1/` now pins a signed private post, its `file` header and its
   file. Nothing that was there before has changed.
4. The old form, plus 16 bytes, is refused by its size. That is right only if
   none was ever published. I found none in round 1, and did not look at hosts.

### The findings of round 1

1. **The file did not commit to its key: closed.** With that, the ballot text and
   two posts that name one file are covered too, with no rule of their own.
   Taking the `file` lines out of the text hash is right.
2. **"The first four": closed.** The format now says what the code does, and the
   other reading fails a test.
3. **The temporary file: closed on macOS.** The same picture that made a file of
   109 MB now makes none, and dropping the line fails a test. The pixels stay in
   memory instead. Linux and Windows are not checked.
4. **The four breaks: closed.** Each now fails a test. My break for "an edit takes
   the oldest key" was wrong in round 1: it changed nothing. I made it again
   properly. The old tests did miss it, and the new one catches it.
5. **No private post with a picture in `test/formats/`: closed.**

### One effect of the new text hash

This is not a finding, because a public image behaves the same.

1. Someone can mark a post whose picture they could not see: an older nntp2 shows
   only the description, and so does a post with a wrong key in its header.
2. The mark still holds once the picture shows. The picture cannot be another one
   than the name in the body fixes. But the person who marked it never saw it.

### The nine questions, where the answer changed

1. **Signatures:** no change. The signed name now fixes the picture too.
2. **Keys:** yes. The file key is the input of two derivations, each with its own
   label.
3. **Encryption:** yes, and now without the exception for two keys.
4. **Randomness:** no change.
5. **Other people's keys:** a wrong key is now refused before anything is
   decrypted.
6. **Bad input:** yes. A file cut inside `commit` is refused by its size.
7. **The secret:** yes, and finding 3 of round 1 no longer stands in the way.
8. **What shows:** 32 more bytes that look random. Nothing else.
9. **For good:** yes. Both the file and the header are pinned.

### The breaks

17 breaks, one at a time. 15 were noticed. The two that were not are finding 1.

1. **The commitment:** no check, 4 bytes, 31 bytes, the label of the encryption
   key, a plain SHA-256.
2. **The additional data:** dropped on both sides, and only when opening.
3. **The sizes:** the check without the 32 bytes, the most without them, and no
   check in `openFile`.
4. **The rest:** a fixed file key, padding that is not zeros, the first four
   values, a plain name in a private item, the oldest key in an edit, `file` lines
   in the text hash, and the line for libvips.

### Needs a person who knows cryptography

1. The commitment no longer needs one before it is built: it has a published form
   that it follows. A person who reviews private posts should still read it.
2. The questions marked (R) in private-posts-review are still open.

### Not checked

1. `npm run check` and the app, as asked. In a copy, `sealedfile`, `private`,
   `trustmarks`, `formats`, `signing`, `items`, `scale` and `upgrade` all pass.
2. What the merge brings in from main.
3. Temporary files on Linux and Windows.
