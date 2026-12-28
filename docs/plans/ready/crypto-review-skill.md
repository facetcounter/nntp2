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
