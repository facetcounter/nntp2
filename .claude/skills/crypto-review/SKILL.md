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
   whole, and "Signed files", "Private items", "Sealed files", "Encryption
   keys", "Private memory" and "Verifying" in the
   [format](../../../docs/format.md). Their rules are what the code promises.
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

1. **Signatures.** Are the exact bytes signed and verified, under the key the
   reader expects and not the one the file names, before anything else in the
   file is used? Can something signed for one purpose pass for another, and does
   what stops it do so on purpose, or by luck? Are the author, the id and the
   version all covered by the signature?
2. **Keys.** Where does each key come from, and is it used for one thing
   only? Does each derivation have its own label? Can two different inputs to
   a derivation join into the same bytes, such as a label and a value with no
   length or separator between them?
3. **Encryption.** Does each key encrypt exactly one text, also on a retry, an
   edit and an upgrade? Can one file open under two keys, as AES-GCM allows?
   Do all readers see the same text, and does each hash that vouches for it,
   such as a trust mark's, fix the key too?
4. **Randomness.** Does all of it come from WebCrypto, and can no caller
   choose it or reuse it, or pass in a key, a salt, a label or a size?
5. **Other people's keys.** What does a malformed, weak, copied or someone
   else's key do, in a profile and in a slot?
6. **Bad input.** Cut short, too long, given twice, out of order, at the end
   of its range: is it refused with `InvalidFile` by everyone who can check
   it, also without a key, before anything is decrypted, without a crash and
   without stopping the rest of the feed? Is opened text checked too?
7. **The secret.** Follow the secret, every key made from it, and opened text,
   to every log, error, response, file, cache and commit, also the temporary
   files of a library.
8. **What shows.** What does an onlooker learn from the bytes, their order,
   size and timing, and from comparing two versions in the history, also when
   a clock is wrong? Does the app, the site, the README, the format or a skill
   promise more than that, or leave it out?
9. **For good.** What can never change once it is published, and does a file
   in `test/formats/` pin it? Does the format give every label, input and rule
   so exactly that a reader written from it alone agrees with the code?
10. **Put back or taken away.** What happens when whoever serves the
    repository gives an older file that verifies, or none, also after a
    restart? When a file is missing, refused or from a newer version, is
    anything written over it, and is the user told why and asked first?

The numbered questions in private-posts-review are about one design, and stay
there. Answer them too when the change touches private posts.

## Break each check

This is for a full review only. It is the slow part.

1. For each check that a question rests on, break it on purpose, one at a
   time: drop it, invert it, compare only a part, move it after the use, reuse
   a key, take a label out, put opened text in an error.
2. Run each break against the one test file that should notice, such as
   `test/private.test.ts` for `src/seal.ts`, and not against several. One that
   it does not notice is a finding, even when the code is right: the check
   could go in the next change and nobody would know.
3. Undo each break before the next, and end with `git status` clean.
4. Run one review at a time, with no other session running tests. Each slows
   the other down.
5. When the brief gives a limit on time, stop when it is up, and report what
   there is and what was not reached.

## Never invent

1. Compare each construction with a published one, and name the document and
   its version, such as RFC 5869 for HKDF or NIST SP 800-38D for AES-GCM. Say
   where this code differs from it, and whether the format names it too.
2. Never write that something "is secure". Say what holds against whom, and
   what the answer rests on.
3. Where the review cannot settle a question, or there is no published match,
   write "needs a person who knows cryptography", and why. A review that
   names none has probably not looked hard enough.
4. These kinds of question go to that person:
   1. Whether a construction fits a use it was not published for, such as
      sealing to oneself through a KEM.
   2. Whether a label alone is enough to keep two uses of one key apart, or
      two values made from one key in different ways.
   3. How often one key may be used, when every use is kept for ever.
   4. What the definition of a primitive leaves open, or a later version of
      it could change, such as `MLKEM768-X25519` in WebCrypto.
   5. Whether padding hides enough for what is inside.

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

Every review leaves a record in `docs/reviews/crypto/`, also a quick one and
one that finds nothing. Write it as the
[crypto-review-record skill](../crypto-review-record/SKILL.md) says, with what
this skill lacked at its end. Leave this skill as it is: the user reads those
lists and decides what changes in it.
