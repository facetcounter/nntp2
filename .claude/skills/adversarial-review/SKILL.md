---
name: adversarial-review
description: Read this when you are asked for an adversarial review, or to look for faults, security holes, side effects, broken conventions or missing tests in a pull request, a branch or a part of the code.
---

# Adversarial review

This review finds what breaks. Two other reviews exist, and only the user
starts them: `/nit-review` finds small things to tidy, in the
[nit-review skill](../nit-review/SKILL.md), and `/crypto-review` checks keys,
signing and encryption against a fixed list of questions, in the
[crypto-review skill](../crypto-review/SKILL.md).

An adversarial review tries to break the code. It starts from the belief that
there are faults in it, and ends with a list of those that are shown to be
real. It changes no code: fixing comes after the user has seen the list.

## Before you look

1. Settle what is reviewed: a pull request, a branch against `origin/main`, or
   named files. Review the code as it is at the end, and use the diff to find
   where to look. A fault that a later commit fixed does not count.
2. Read the guidelines, because half of what you look for is a breach of them:
   `CLAUDE.md`, the [README](../../../README.md), the
   [format](../../../docs/format.md), and every skill that the table in
   [.claude/skills/README.md](../README.md) gives for a file in the review.
   Read each `SKILL.md` whole. A description does not hold the rules.
3. Read the plan in `docs/plans/done/` for the work. Its "Design" says what was
   promised, and its "Result" is a claim to test. So is a comment, and so is
   the name of a test.
4. Review in a session that did not write the code. The one that wrote it
   believes the same wrong things the code does.
5. Act as a simulated user, with repositories on the same disk. Never use the
   real `me/` or the real key file, and publish nothing to GitHub without
   asking the user.

## What to look for

Go through every heading. Write down that one had nothing, so that it does not
look forgotten.

### Side effects

1. Find everything that calls what changed, with `grep`, and not only the
   files in the diff. Ask what each caller relied on that is no longer so.
2. Stop each change halfway: an error, a closed terminal, a full disk, a lost
   network. Say what is left in `me/` and in `connections/`, and whether doing
   it again repairs it.
3. Do it twice, and do two at once: two tabs, or the app and a command.
4. Look for a verb that only reads and yet writes or uses the network, for a
   publish of more than the user was shown, and for a query that is not
   invalidated after a change.

### Security

1. List what a stranger controls: a profile, an item, a connection line, an
   address, a file's name, an image, a repository's contents, a git message.
   Follow each to where it is used: a path, an argument to git or `gh`, a
   link, the page, the terminal.
2. Try to run a command, write outside the directory, pass as someone else,
   make a request that tells another site who is reading, or stop the rest of
   the feed with one bad file.
3. Follow the secret. Try to get it into a response, a log, an error, a commit
   or a worktree, and try to have the key file overwritten.
4. Check each rule under "Security" in the [app skill](../app/SKILL.md) and
   under "The secret" and "Signing and verifying" in the
   [keys-and-encryption skill](../keys-and-encryption/SKILL.md) against the
   code, one by one.
5. A fuller check of keys, signing and encryption is in the
   [crypto-review skill](../crypto-review/SKILL.md). The user can ask for it
   with `/crypto-review`.

### Conventions

1. Check the change against each numbered rule of the skills you read. Cite the
   skill and the rule's number in the finding.
2. Compare it with the code beside it. Two ways of doing one thing is a
   finding when the skills name one of them, or when the two give different
   results.
3. Look for the opposite too: a skill, the README or the format that the change
   made wrong. A stale rule misleads everyone after it.

### Tests

1. Break the code on purpose, one place at a time, and run the test that should
   notice. Invert a condition, drop a check, return early. When nothing fails,
   that is a finding. Undo each break, and end with `git status` clean.
2. List what the change refuses and how it can fail, and find the test of each.
   The path that works is usually tested, and the refusal is not.
3. Look for a test that cannot fail: one that checks a stand-in, looks before
   the answer arrives, or has a name that says more than it checks.

### The walkthrough

`docs/walkthrough.md` says what a person does, `scripts/walkthrough.ts` does
it, and the app has to match both.

1. Compare the document with the script, step by step from scenario 2. A step
   or a "sees" that the script does not check is a finding, and so is a check
   that the document does not mention. The document says that the script leaves
   scenario 1 out.
2. Compare the words in quotation marks with the text in `app/web/`. A button
   that was renamed is easy to miss.
3. Find each thing a user can do that is in no scenario: go through the verbs
   in `src/verbs/index.ts` and the pages in `app/web/usePage.ts`. Not all of
   them need one. Say which a user would meet and which would break unseen.
4. Check that each scenario starts where the last one ended, that the table of
   scenarios and the table of commands are complete, and that each row of "If
   something looks wrong" still quotes what the app says.

### The page

1. For each piece of interface that changed, find its guide through
   [guides/INDEX.md](../web-platform/guides/INDEX.md), as the
   [web-platform skill](../web-platform/SKILL.md) says, and compare. Look for
   script that does what the browser already does, for a newer feature with no
   fallback, and for ARIA where an element already means it.
2. Check the [accessibility skill](../accessibility/SKILL.md) and the
   [front-end skill](../front-end/SKILL.md): labels, where the focus goes,
   what is read out, state kept in the wrong place, a colour outside the
   custom properties.
3. Where a guide and a skill disagree, the skill wins.

### What is missing

1. Compare the plan's "Design", "Tests" and "Done when" with what is there.
   Something left out and not said under "Result" is a finding.
2. Check that a verb has its command, its route, its row in the README and its
   entry in `site/verbs.ts`, as "Adding a verb" in the
   [verbs skill](../verbs/SKILL.md) says.

## What counts as a finding

1. A finding names the file and line, what someone does or what state things
   are in, and what goes wrong. For a convention, what goes wrong is the rule
   that is broken. Drop anything without all three.
2. Taste is not a finding. If no skill asks for it and nothing breaks, leave
   it out. Small things that break nothing are for the
   [nit-review skill](../nit-review/SKILL.md), which the user can ask for with
   `/nit-review`.
3. Try to prove each finding wrong before you report it: read the caller that
   may already check, and run it. When you can start other agents, give this to
   one that did not find it. Say which findings you ran and which you only
   read.
4. Show a fault with a failing test or with steps. Keep the test out of the
   branch until the user has agreed to the fix.

## The report

1. Give each finding a level and put the worst first. **High** loses or
   changes content, exposes the secret, accepts a forgery, or runs someone
   else's code. **Medium** makes something a user does fail or mislead them, or
   leaves a guard against a high fault with no test. **Low** is everything else,
   such as a broken convention that harms no user.
2. End with what was reviewed, which headings had nothing, and what you could
   not check. A short list that says so is better than one filled up.
3. Tell the user about a high finding directly. This repository is public, so
   never put a finding that another person could use against a user in a plan,
   a commit or a pull request before its fix is ready. The
   [plans skill](../plans/SKILL.md) says how to mark its issue.
4. Fix nothing until the user has chosen what to fix. Each fix then has a test
   that fails without it. One that is not fixed yet gets a file in
   `docs/issues/open/`, as the [plans skill](../plans/SKILL.md) says.
5. When the same fault could be made again, propose the rule that would have
   prevented it, and the skill it belongs in.
