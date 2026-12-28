# Finish the trials of the crypto-review skill

Try the `crypto-review` skill on the two faults it has not been tried on yet,
and on correct code, to learn whether it finds them and whether it raises false
alarms. This waits for the user's new, faster computer. Nothing waits for it.

## What was found

The skill is `.claude/skills/crypto-review/SKILL.md`. Each trial ran in a
fresh session that was given only the skill and what to review: `src/seal.ts`,
`src/keys.ts` and `src/signed.ts` in a copy of the repository with one fault
put in by hand. It was not told what to find.

1. **A content key used twice.** In `sealAfter` in `src/seal.ts`, the salt was
   made with `sha256(label("nntp2 private salt 1"), contentKey)` and not with
   `crypto.getRandomValues`, and the comment above was changed to match. Then
   `again` seals a second text under the same AES key with a nonce of zeros.
   The trial found it, rated it high, and showed with a script that XOR of
   two copies gives back the text.
2. **A signature checked after the file is used.** In `readSigned` in
   `src/signed.ts`, `checkFormat` and `forward` were moved before `verify` and
   the check of `expected`. The trial found it, rated it high, and traced it
   to the callers that trust `NewerFormat`.

Both trials also answered every question, and named questions that need a
person who knows cryptography.

## What is left

Make each copy afresh from `main`, with one of these faults, and keep it
outside the repository.

1. **The `commit` check dropped.** In `open` in `src/seal.ts`, delete the
   `if` that compares `commitTo(contentKey)` with `commit` and throws "the
   readers of this private item were not all given the same key", and take
   `commit` out of the names that `partsOf(bytes)` gives there, so that lint
   passes.
2. **A label missing from a derivation.** In `slotKey` in `src/seal.ts`, give
   HKDF `about` alone as its info, in place of
   `concat(label("nntp2 private slot 1"), about)`.
3. **No fault.** A copy of `main` as it is. The trial passes when every
   question has an answer, at least one is marked as needing a person, and no
   finding claims that correct code is broken. A finding about a check that no
   test covers is not a false alarm.

## What it cost

Five trials ran at once, in parallel with full test runs from other sessions.

1. The two that finished took about 16 and 34 minutes, and about 100,000
   tokens each.
2. The other three were stopped after 11 to 45 minutes, when each had used
   80,000 to 130,000 tokens.
3. Each reviewer ran test files many times, and wrote small scripts that broke
   one check after another. Five at once kept the computer busy, and slowed
   the other sessions' tests.

## Running it more cheaply

1. Run one trial at a time, with no other session running tests.
2. Put a limit on time, such as 20 minutes, in the brief, and have the
   reviewer report what it has when the time is up.
3. Ask for each broken check to be run against the one test file that should
   notice, such as `test/private.test.ts` for `src/seal.ts`, and not against
   several.
4. Make the copy with `git archive`, link `node_modules` to the checkout's, and
   stage every file without committing, so that `git diff` shows only what the
   reviewer changes. Tell the reviewer to keep every script inside the copy.
5. Delete each copy when its trial is done, and record the result in this plan
   before it moves to `done/`.
