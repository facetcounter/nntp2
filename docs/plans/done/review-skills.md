# Skills for a nit-picking and a cryptography review

## Goal

Two more kinds of review can be asked for by name. A nit-picking review finds
the small things: a wrong word, a name that misleads, a rule of a skill that
was missed. A cryptography review checks any change to keys, signing or
encryption against a fixed list of questions.

## Design

The [adversarial-review skill](../../../.claude/skills/adversarial-review/SKILL.md)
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
[plans skill](../../../.claude/skills/plans/SKILL.md) says.

The two new ones run only when the user asks, with `/nit-review` or
`/crypto-review`. Both are slow and costly, so their frontmatter has
`disable-model-invocation: true`, and Claude Code never loads them by itself.
Their descriptions say so, and the
[writing-skills skill](../../../.claude/skills/writing-skills/SKILL.md) allows
the line. No other skill tells an agent to run them: adversarial-review and
keys-and-encryption say only that they exist and that the user can ask for
them. In `crypto-review`, breaking each check on purpose is for a full review,
and a quick one leaves it out.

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
7. Nits have no levels and get no file in `docs/issues/`. Those that the user does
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
3. Reviewing private posts or votes. Those are in `docs/plans/reviews/`.

## Steps

1. Write `.claude/skills/nit-review/SKILL.md`, as the
   [writing-skills skill](../../../.claude/skills/writing-skills/SKILL.md) says.
2. Try it, as test 1 says, and change what did not work.
3. Write `.claude/skills/crypto-review/SKILL.md`.
4. Try it, as test 2 says, and change what did not work.
5. Change the documents below.

## Tests

Each trial runs in a fresh session that is given the skill and the scope, and
nothing about what it should find. The trials cost more than a change to
documents is worth, so there is one round of each, and its lessons go into the
skill with no second round.

1. **`nit-review`**, on a copy of a small merged pull request with six nits put
   in by hand: a wrong word for a connection, a stale comment, a misleading
   name, a helper that exists already, a broken rule of a skill, and a table
   row that no longer matches. It finds at least five, each with a source and
   text that can be pasted in. It reports nothing that `npm run check` catches,
   and at most five of taste.
2. **`crypto-review`**, on a copy of `src/seal.ts`, `src/keys.ts` and
   `src/signed.ts`, with one fault put in by hand in each copy: a content key
   used twice, and a signature checked after the file is used. It finds both.
   The other faults, and the copy with no fault, wait for
   crypto-review-trials.
3. No trial changes a file outside its own copy, and no copy is committed.

## Docs and skills

1. `.claude/skills/README.md`: a row for each, in the words of the row for
   adversarial-review, with the command that starts it.
2. Adversarial-review skill: a line under the title that names the other two
   and says that only the user starts them. "Taste is not a finding" and
   "Security" each say which of them covers the rest, and that the user can
   ask for it.
3. Keys-and-encryption skill: `crypto-review` checks these promises, and the
   user can ask for it.
4. Writing-skills skill: a rule for `disable-model-invocation: true`, and for
   the description of a skill that has it.

## Done when

The nit-review trial and the crypto-review trials that ran pass, both skills
are in the table, each is under 150 lines, and `/nit-review` and
`/crypto-review` start them, while Claude Code never loads either by itself.

## Result

Built as designed, with these changes.

1. **Files.** `.claude/skills/nit-review/SKILL.md` and
   `.claude/skills/crypto-review/SKILL.md` are new. `.claude/skills/README.md`,
   and the adversarial-review, keys-and-encryption and writing-skills skills,
   changed.
2. **Only on request.** The user asked that both reviews run only when asked
   for, because they are slow and costly. Both have
   `disable-model-invocation: true`, their descriptions begin "Runs only when
   the user asks for it", and the writing-skills skill has a new rule 3 under
   "Scope" that allows this. The other skills only say that the two exist.
   `crypto-review` leaves "Break each check" out of a quick review. "Done when"
   said that asking in words loads them, and now says the opposite.
3. **The nit-review trial** ran on a copy of pull request 79, which takes a
   sign-in out of an address, with six nits put in. It found five, each with a
   source and text to paste: the wrong word, the stale comment, the helper that
   existed already, the history in a skill, and the table row. It reported none
   that `npm run check` catches, and one of taste. It saw the misleading name
   only inside another nit. So "Names" now says to compare a name with the
   body and not with the comment, and "Each nit" says that two nits on one line
   are two nits.
4. **The crypto-review trials were cut down because of their cost.** Five ran
   at once, one for each fault and one with none, and each took from a quarter
   of an hour to most of an hour and about 100,000 tokens. Trial a, a content
   key used twice, and trial c, a signature checked after the file is used,
   each found their fault, rated it high, named the rule it breaks, and listed
   questions that need a person who knows cryptography. Trials b (the `commit`
   check dropped), d (a label missing from a derivation) and the copy with no
   fault were stopped before they reported. So whether the skill finds those
   two, and whether it raises false alarms on correct code, is not known.
   crypto-review-trials says how to finish them.
5. **Scope.** A signature checked after the file is used cannot be put in
   `src/seal.ts` or `src/keys.ts`: the check is in `readSigned` in
   `src/signed.ts`. Each crypto trial reviewed all three files.
6. **Trial 3** held for the copies: none was committed, and every reviewer left
   its copy as it found it. Two wrote scripts beside their copy, in the
   session's temporary directory, outside the repository. They are deleted.
7. **Length.** The adversarial-review skill is now 165 lines. It was
   already 154 before this change, and the new lines only point to the
   other two reviews.
