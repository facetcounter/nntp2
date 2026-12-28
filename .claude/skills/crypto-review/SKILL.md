---
name: crypto-review
description: Runs only when the user asks for it with `/crypto-review`. A cryptography review of a change, a plan or a part of `docs/format.md` that makes a key, signs, verifies, hashes, encrypts or opens, such as one to `src/keys.ts`, `src/seal.ts`, `src/private.ts`, `src/signed.ts` or `src/own/keyfile.ts`.
disable-model-invocation: true
---

# Cryptography review

A cryptography review checks a change to keys, signing or encryption against
a fixed list of questions, and answers every one of them. It ends with those
answers and the findings they show. It changes no code until the user has
chosen.

It is one of three reviews. The
[adversarial-review skill](../adversarial-review/SKILL.md) asks what breaks,
and the [nit-review skill](../nit-review/SKILL.md) what is untidy. This one
asks whether each promise holds, and why. It does what "Before you look", "What
counts as a finding" and "The report" in adversarial-review say, except where
this skill says otherwise.

## When

1. Run it only when the user asks for it, with `/crypto-review`. It is slow
   and costly, so no plan, skill or other review starts it.
2. It fits a change to `src/keys.ts`, `src/seal.ts`, `src/private.ts`,
   `src/signed.ts` or `src/own/keyfile.ts`, or any other change that makes a
   key, signs, verifies, hashes, encrypts or opens. It also fits a plan, or a
   change to `docs/format.md`, that does any of these, before it is built:
   what is published stays, so the format is the hardest part to change later.
3. A full review answers the questions and breaks each check. When the user
   asks for a quick one, answer the questions and leave out "Break each
   check", and say in the report that it was left out.

## Before you look

1. Read the [keys-and-encryption skill](../keys-and-encryption/SKILL.md)
   whole, and "Signed files", "Private items", "Encryption keys" and
   "Verifying" in the [format](../../../docs/format.md). Their rules are what
   the code promises.
2. Write down who could attack, what each of them has, and what is promised
   against each. Start from "The threat model" in
   [private-posts-review](../../../docs/plans/reviews/private-posts-review.md), and
   add whoever the change brings in. Measure every answer against that list.
3. Review in a session that did not write the code, for the reason that
   adversarial-review gives in rule 4 of "Before you look".

## The questions

Answer every one: yes or no, why, and the test or the line that shows it.
"Does not apply" needs a reason too. A question without an answer is a gap in
the review, and the report says so.

1. **Signatures.** Are the exact bytes signed and verified, and is the
   signature checked before anything else in the file is used? Can something
   signed for one purpose pass for another? Are the author, the id and the
   version all covered by the signature?
2. **Keys.** Where does each key come from, and is it used for one thing
   only? Does each derivation have its own label? Can two different inputs to
   a derivation join into the same bytes, such as a label and a value with no
   length or separator between them?
3. **Encryption.** Does each key encrypt exactly one text, also on a retry, an
   edit and an upgrade? Do all readers see the same text, and what stops an
   author from giving them different ones?
4. **Randomness.** Does all of it come from WebCrypto, and can no caller
   choose it, pass it in or reuse it?
5. **Other people's keys.** What does a malformed, weak, copied or someone
   else's key do, in a profile and in a slot?
6. **Bad input.** Cut short, too long, given twice, out of order: is it
   refused with `InvalidFile`, without a crash, and without stopping the rest
   of the feed?
7. **The secret.** Follow the secret, every key made from it, and opened text,
   to every log, error, response, file, cache and commit.
8. **What shows.** What does an onlooker learn from the bytes, their size and
   their timing, and does the app or the site promise more than that?
9. **For good.** What can never change once it is published, and does a file
   in `test/formats/` pin it?

The numbered questions in private-posts-review are about one design, and stay
there. Answer them too when the change touches private posts.

## Break each check

This is for a full review only. It is the slow part, and a quick review
leaves it out.

1. For each check that a question rests on, break it on purpose, one at a
   time: drop it, invert it, move it after the use, reuse a key, take a label
   out. Run the tests that should notice: `test/signing.test.ts`,
   `test/private.test.ts`, `test/privateposts.test.ts` and
   `test/formats.test.ts`, and the test file for what changed.
2. A break that no test notices is a finding, even when the code is right. The
   check could go in the next change and nobody would know.
3. Undo each break before the next, and end with `git status` clean.

## Never invent

1. Compare each construction with a published one, and name the document and
   its version, such as RFC 5869 for HKDF or NIST SP 800-38D for AES-GCM. Say
   where this code differs from it.
2. Never write that something "is secure". Say what holds against whom, and
   what the answer rests on.
3. Where the review cannot settle a question, or there is no published match,
   write "needs a person who knows cryptography", and why. A review that
   names none has probably not looked hard enough.

## The report

1. Answer the questions in order, then list the findings, with the levels of
   "The report" in the adversarial-review skill. A promise that does not hold
   is high.
2. End with the threat model it was measured against, and the questions that
   need a person.
3. This repository is public. Tell the user directly about a finding that
   could be used against a user, and put it in no plan, commit or pull request
   until its fix is ready, as rule 5 of "An issue" in the
   [plans skill](../plans/SKILL.md) says.

## The record

Every review leaves a record, also a quick one and one that finds nothing. A
review that lives only in a session cannot be found again, and nobody can
tell later which code no review has read.

1. Write the report to `docs/reviews/crypto/<date>-<subject>.md`, such as
   `docs/reviews/crypto/2026-12-27-private-memory-plan.md`, in a worktree of its
   own, and give the user the commands for it.
2. Start the record with "Scope", before any answer. A gap is found by
   comparing scopes, so write each of these, and "none" where there is none:
   1. What was reviewed: a plan by path, or a change as
      `git diff <from>...<to>` with both full commit hashes and the number
      of its pull request, or files as they are at a commit.
   2. Each file that was read, with the functions that were read in it.
   3. What was left out: the files of rule 2 of "When" that were not read,
      and whatever else the change touches that was not looked at, with the
      reason.
   4. Full or quick, the questions answered, and the questions skipped.
   5. Each check that was broken, with the test file that was run and
      whether it noticed.
   6. The date, the model, and the limit on time if there was one.
3. Give each finding a state: open, fixed with the number of the pull
   request, or turned down with the reason. Change the state in the record
   when it changes, so the record says what is still true.
4. For a finding that rule 3 of "The report" keeps out of the repository,
   write only its level and "withheld until its fix is ready". Write the
   finding in when the fix merges. The count must still be right, or the
   record says less was found than was.
5. Add a line to `docs/reviews/crypto/README.md`: the date, the subject, the
   commit, the files read, and the findings counted by level. To find what
   no review has covered, run `git log <commit>.. -- <file>` for each file
   of the newest record that read it.
