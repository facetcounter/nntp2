# Trials of the crypto-review skill

This record was made on 2026-12-28. The record rule is newer than the trials.
No report of a trial was kept as a file, and none was found in the transcripts
of the sessions, so this says only what
[crypto-review-trials](../../plans/todo/crypto-review-trials.md) and the
sessions' tasks say.

## Scope

1. **What was reviewed:** `src/seal.ts`, `src/keys.ts` and `src/signed.ts`, in
   five copies of `main` as it was on 2026-12-17, outside the repository. Four
   had one fault put in by hand, and one had none. The commit was not kept.
2. **Files read:** not kept.
3. **Left out:** everything but those three files.
4. **Full or quick:** full, with breaks.
5. **Checks broken:** not kept. The breaks that no test noticed became
   [untested-crypto-guards](../../issues/fixed/untested-crypto-guards.md).
6. **When and with what:** 2026-12-17, five sessions at once. The model was
   not looked up.

## Findings and their state

1. Two trials finished and found the fault that was put in: a content key
   used twice, and a signature checked after the file is used. Both faults
   were only in the copies, so there is nothing to fix.
2. Checks in `src/seal.ts`, `src/keys.ts` and `src/signed.ts` that no test
   noticed when broken: fixed, in
   [untested-crypto-guards](../../issues/fixed/untested-crypto-guards.md).
3. Three trials are not done: the `commit` check dropped, a label missing
   from a derivation, and no fault. They are what
   [crypto-review-trials](../../plans/todo/crypto-review-trials.md) is for.
