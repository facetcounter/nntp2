# Review of the rules for group votes

Someone who did not write the rules for [group votes](../done/group-votes.md)
tries to break them: to change a result, to vote twice without being seen, or
to make two honest readers count differently.

Votes and results are signed and kept for good, so a fault in the format or in
the counting costs more once people have voted.

## What is reviewed

1. "Votes" in `docs/format.md`: the three types, the ballot text and the proof.
2. `src/ballot.ts`: checking each type, and counting.
3. `test/votes.test.ts`: a rule that can be broken with every test still
   passing is a finding.

The [adversarial-review skill](../../../.claude/skills/adversarial-review/SKILL.md)
says how to look and how to report. Votes do not wait for this review.
