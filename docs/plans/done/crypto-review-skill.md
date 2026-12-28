# Improve the crypto-review skill from the reviews already run

## Goal

A cryptography review misses less and costs less. The questions of the
[crypto-review skill](../../../.claude/skills/crypto-review/SKILL.md) lead to
every fault that a review of nntp2 has found so far, each run ends by saying
what the skill lacked, and breaking the checks has limits.

## Design

The skill is improved from real reviews, and not from faults put in by hand
as [crypto-review-trials](../todo/crypto-review-trials.md) does. A trial run
once says little, and tests now notice most faults that are put in.

### Replay what was found

1. Collect the faults that reviews have found in the cryptography of nntp2.
   These are known:
   1. A sealed file did not commit to its key. It was found in the review of
      private images, and fixed with them.
   2. A private item whose body has the wrong length was accepted:
      `docs/issues/fixed/untested-crypto-guards.md`.
   3. A label is joined to the item key with nothing between them: question 7
      of [private-posts-review](../reviews/private-posts-review.md).
   4. What the review of the [private-memory](../done/private-memory.md) plan
      changed in it, and the questions it left in
      [private-memory-review](../reviews/private-memory-review.md).
2. Read the records in `docs/reviews/crypto/` too, and take in every finding
   they hold.
3. For each one, name the question under "The questions" in the skill that
   would lead a reviewer to it.
4. Where no question does, change a question or add one. A question is added
   only for a fault that was really found, so the list stays short.
5. A fault that only a person who knows cryptography could have judged goes
   under "Never invent", as a kind of question to hand over.

### Each run says what the skill lacked

"The record" in the skill gets one more part, after the findings: every
finding that no question led to, and every question that gave nothing here.
It is in the record and not only in the report, so that it is still there
when the skill is next changed. The reviewer does not change the skill. The
user reads the list and decides.

The report is kept as a record in `docs/reviews/crypto/`, as "The record" in
the skill says, so the two lists of every run can be read together.

### Limits on breaking the checks

"Break each check" in the skill takes what the trials learned about cost:

1. Run one review at a time, with no other session running tests.
2. A review has a limit on time when the brief gives one, and reports what it
   has when the time is up. "Scope" in the record already has a place for
   the limit.
3. Run each broken check against the one test file that should notice, and
   not against several.

### After the first pass over private posts

Steps 3 to 5 of [private-posts-review](../reviews/private-posts-review.md)
answer 21 questions that were written for this code. Each one that finds
something the skill's own questions would not have led to is replayed as
above.

## Steps

1. Replay the known faults, and change the questions.
2. Add the part to "The record".
3. Put the limits in "Break each check", and take them out of
   "Running it more cheaply" in
   [crypto-review-trials](../todo/crypto-review-trials.md), which then links
   to the skill for them.
4. After the first pass over private posts has written its answers, replay
   what it found.

Steps 1 to 3 are one pull request. Step 4 is another.

The skill is at the 150 lines that the `writing-skills` skill allows. Shorten
it as these parts go in. If it cannot stay under, move "The record" to a
skill of its own, since keeping records is a second subject.

## Tests

None. Only skills and plans change.

## Docs and skills

1. `.claude/skills/crypto-review/SKILL.md`, written as the `writing-skills`
   skill says.
2. `docs/plans/todo/crypto-review-trials.md`.

## Done when

Every known fault has a question in the skill that leads to it, or a line
under "Never invent". "The record" asks for what the skill lacked, and
"Break each check" has the three limits.

## Result

Built in two pull requests, with these changes to the plan.

1. **Steps 1 to 3** changed `.claude/skills/crypto-review/SKILL.md` and
   `docs/plans/todo/crypto-review-trials.md`. The skill would have passed 150
   lines, so "The record" is now a skill of its own,
   `.claude/skills/crypto-review-record/SKILL.md`, and "What the skill lacked"
   is asked for there. `.claude/skills/README.md` and
   `docs/reviews/crypto/README.md` point to it.
2. **Step 4** replayed the
   [first pass over private posts](../../reviews/crypto/2026-12-28-private-posts-first-pass.md)
   and changed `.claude/skills/crypto-review/SKILL.md` only. No question is
   new. The gaps are closed inside the questions that came nearest, and in
   "Break each check" and "Never invent". The numbers are those of the record:

   | Finding | What leads to it now |
   |---------|----------------------|
   | 1, 18: no document for `MLKEM768-X25519`, another Node | "Never invent" 2 |
   | 2, 11: a slot that Node refuses, more padding than the format says | Question 9 |
   | 3, 4: odd keys, and someone else's key | Question 5 |
   | 5, 9, 16: noticed only by a fixture, an error's words or another test | "Break each check" 3 |
   | 6: a label joined to the item key | Question 2, as before |
   | 7, 10: guards that no test notices | "Break each check" 3 and 4 |
   | 8: no deniability | Question 8 |
   | 12: a shuffle tested with two slots | "Break each check" 1 |
   | 13: opened text in an error | Question 7, as before |
   | 14: the cost of a post with 255 slots | Question 6 |
   | 15: only the signature stops a reader | Question 3 |
   | 17: the README does not say it is not reviewed | Question 8 |

3. **The limit of one test file** is now one file, and `test/formats.test.ts`
   only when that one passes. A reviewer who ran `test/private.test.ts` alone
   missed that the fixtures notice two of the breaks.
4. **Sessions that share a review** each get their questions by name and a
   worktree of their own for breaking checks. In the first pass nobody answered
   question 1, and three sessions broke checks in one worktree.
5. **No question was taken out.** Question 4, randomness, gave nothing to any of
   the three reviewers. One pass is too little to drop it for, and a fault there
   would be among the worst.
6. The changed skill has not been run on a review. That each question leads to
   its finding is a reading of the reports, and not a test.
