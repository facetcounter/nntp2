---
name: crypto-review-record
description: Read this when you write or change a record of a cryptography review in `docs/reviews/crypto/`, fix a finding that is in one, or look for the cryptography code that no review has read.
---

# Records of cryptography reviews

Every review that the [crypto-review skill](../crypto-review/SKILL.md)
describes leaves a record, also a quick one and one that finds nothing. A
review that lives only in a session cannot be found again, and nobody can
tell later which code no review has read.

## Writing one

1. Write the report to `docs/reviews/crypto/<date>-<subject>.md`, such as
   `docs/reviews/crypto/2026-12-27-private-memory-plan.md`, in a worktree of its
   own, and give the user the commands for it.
2. Start the record with "Scope", before any answer. A gap is found by
   comparing scopes, so write each of these, and "none" where there is none:
   1. What was reviewed: a plan by path, or a change as
      `git diff <from>...<to>` with both full commit hashes and the number
      of its pull request, or files as they are at a commit.
   2. Each file that was read, with the functions that were read in it.
   3. What was left out: the files of rule 2 of "When" in the crypto-review
      skill that were not read, and whatever else the change touches that was
      not looked at, with the reason.
   4. Full or quick, the questions answered, and the questions skipped.
   5. Each check that was broken, with the test file that was run and
      whether it noticed.
   6. The date, the model, and the limit on time if there was one.
3. Give each finding a state: open, fixed with the number of the pull
   request, or turned down with the reason. Change the state in the record
   when it changes, so the record says what is still true.
4. For a finding that rule 3 of "The report" in the crypto-review skill keeps
   out of the repository, write only its level and "withheld until its fix is
   ready". Write the finding in when the fix merges. The count must still be
   right, or the record says less was found than was.
5. After the findings, list what the crypto-review skill lacked: each finding
   that no question led to, and each question that gave nothing here. Write
   "none" where there is none, and name a withheld finding by its number only.
   Leave that skill as it is: the user reads the lists of every run and
   decides.
6. Add a line to `docs/reviews/crypto/README.md`: the date, the subject, the
   commit, the files read, and the findings counted by level. To find what
   no review has covered, run `git log <commit>.. -- <file>` for each file
   of the newest record that read it.
