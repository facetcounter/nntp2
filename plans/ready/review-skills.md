# Skills for a nit-picking and a cryptography review

## Goal

Two more kinds of review can be asked for by name. A nit-picking review finds
the small things: a wrong word, a name that misleads, a rule of a skill that
was missed. A cryptography review checks any change to keys, signing or
encryption against a fixed list of questions.

## Design

The [adversarial-review skill](../../.claude/skills/adversarial-review/SKILL.md)
looks for faults that can be shown to break something. It leaves out taste, and
it is general about cryptography. Each new skill covers one of those. Neither
repeats it: they link to its sections and say what differs.

| Skill | It asks | It ends with |
|-------|---------|--------------|
| `adversarial-review` | What breaks? | Findings, with levels |
| `nit-review` | What is untidy, unclear or out of step? | Short edits to take or leave |
| `crypto-review` | Does each promise hold, and why? | An answer to every question |

All three only report, and change no code until the user has chosen. No plan or
pull request waits for any of them, as the
[plans skill](../../.claude/skills/plans/SKILL.md) says.

### `nit-review`

1. **Scope.** The lines that a branch or a pull request changes, and the
   documents that describe them. It does not go through old code.
2. **Not a nit:** anything `npm run check` already catches, such as formatting,
   lint and types.
3. **What to look for:**
   1. Words: the README's word for each thing, the same one every time; text in
      the app, commands and errors that is unclear; a typing mistake.
   2. Names that say more, less or something other than what the code does.
   3. Comments that repeat the code, are out of date, or tell its history.
   4. Code that is not needed: an unused export, a check that cannot fail, a
      helper that exists elsewhere already.
   5. Small breaches of a numbered rule in a skill.
   6. Documents: lists, links, tables and examples that no longer match.
4. **Each nit** has the file and line, what is there, the exact text to put in
   its place, and its source: the skill and rule number, or the file that does
   it the other way.
5. **Taste** is a nit with no source. It is marked "taste", and there are at
   most five, so that they do not bury the rest.
6. The same nit in many places is one nit, with the list of places. If it would
   come back, propose an ESLint rule, or a rule in a skill, in place of finding
   it again by hand.
7. Nits have no levels and get no file in `issues/`. Those that the user does
   not take are dropped.
8. Something that breaks for a user is no nit. Report it first and apart, as
   "What counts as a finding" in the adversarial-review skill says.

### `crypto-review`

1. **When.** A change to `src/keys.ts`, `src/seal.ts`, `src/private.ts`,
   `src/signed.ts` or `src/own/keyfile.ts`, or anything else that makes a key,
   signs, verifies, hashes, encrypts or opens. Also a plan or a change to
   `docs/format.md` that does, because the format is hardest to change later.
2. **Before looking,** write down who could attack, what each of them has, and
   what is promised against each. Start from "The threat model" in
   [private-posts-review](../reviews/private-posts-review.md).
3. **The questions.** Every one gets an answer: yes or no, why, and the test or
   the line that shows it. "Does not apply" needs a reason.
   1. **Signatures.** Are the exact bytes signed and verified, and before
      anything else in the file is used? Can something signed for one purpose
      pass for another? Are the author, the id and the version all covered?
   2. **Keys.** Where does each come from, and is it used for one thing only?
      Can two different inputs to a derivation join into the same bytes?
   3. **Encryption.** Does each key encrypt exactly one text, also on a retry,
      an edit and an upgrade? Do all readers see the same text?
   4. **Randomness.** Does it all come from WebCrypto, and can no caller choose
      it?
   5. **Other people's keys.** What does a malformed, weak or copied key do?
   6. **Bad input.** Cut short, too long, given twice, out of order: is it
      refused, without a crash and without stopping the feed?
   7. **The secret.** Follow it, and opened text, to every log, error, response,
      file and commit.
   8. **What shows.** What does an onlooker learn, and does the app promise
      more than that?
   9. **For good.** What can never change once it is published, and does a file
      in `test/formats/` pin it?
4. **Break each check on purpose**, one at a time, and run its test. A break
   that nothing notices is a finding. Undo each one.
5. **Never invent.** Compare a construction with a published one, and name the
   document and its version. Where the review cannot settle a question, or
   there is no published match, it says "needs a person who knows
   cryptography", and why. It never says that something "is secure".
6. The levels, and what must not be written in this public repository, are as
   in "The report" in the adversarial-review skill. A finding that could be
   used against a user goes to the user directly.

The skill holds general questions. The numbered ones in private-posts-review
are about one design, and stay there.

### Left out

1. Running a review by itself on each pull request. They are asked for.
2. An agent of its own in `.claude/agents/`. A skill works in any session, and
   the adversarial-review skill already says to use one that did not write the
   code.
3. Reviewing private posts or votes. Those are in `plans/reviews/`.

## Steps

1. Write `.claude/skills/nit-review/SKILL.md`, as the
   [writing-skills skill](../../.claude/skills/writing-skills/SKILL.md) says.
2. Try it, as test 1 says, and change what did not work.
3. Write `.claude/skills/crypto-review/SKILL.md`.
4. Try it, as test 2 says, and change what did not work.
5. Change the documents below.

## Tests

Each trial runs in a fresh session that is given the skill and the scope, and
nothing about what it should find.

1. **`nit-review`**, on a copy of a small merged pull request with six nits put
   in by hand: a wrong word for a connection, a stale comment, a misleading
   name, a helper that exists already, a broken rule of a skill, and a table
   row that no longer matches. It finds at least five, each with a source and
   text that can be pasted in. It reports nothing that `npm run check` catches,
   and at most five of taste.
2. **`crypto-review`**, on a copy of `src/seal.ts` and `src/keys.ts` with four
   faults put in by hand, one at a time: a content key used twice, the
   `commit` check dropped, a signature checked after the file is used, and a
   label missing from a derivation. It finds all four. On the code with no
   fault put in, it answers every question, and names at least one that needs a
   person.
3. No trial changes a file outside its own copy, and no copy is committed.

## Docs and skills

1. `.claude/skills/README.md`: a row for each, in the words of the row for
   adversarial-review.
2. Adversarial-review skill: a line under the title that says which of the three
   to use. "Taste is not a finding" points to `nit-review`, and "Security" to
   `crypto-review`.
3. Keys-and-encryption skill: a change to these files can be checked with
   `crypto-review`.

## Done when

Both trials pass, both skills are in the table, each is under 150 lines, and
asking for "a nit-picking review" or "a crypto review" of a branch loads the
right one.
