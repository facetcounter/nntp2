---
name: nit-review
description: Runs only when the user asks for it with `/nit-review`. A nit-picking review of a pull request or a branch, which finds small things such as wrong words, misleading names, stale comments, unneeded code, missed rules of a skill or documents out of step.
disable-model-invocation: true
---

# Nit-picking review

A nit-picking review finds the small things that make code and documents
harder to read and to trust: a wrong word, a name that misleads, a comment that
is out of date, a rule of a skill that was missed. It ends with a list of short
edits that the user takes or leaves. It changes no code until the user has
chosen.

It is one of three reviews. The
[adversarial-review skill](../adversarial-review/SKILL.md) asks what breaks,
and the [crypto-review skill](../crypto-review/SKILL.md) asks whether each
promise of keys, signing and encryption holds. This one asks what is untidy,
unclear or out of step.

## Before you look

1. Review the lines that a branch or a pull request changes, against
   `origin/main`, and the documents that describe them. Do not go through old
   code: a nit in a line nobody touched waits for the change that touches it.
2. Read the guidelines, as "Before you look" in the adversarial-review skill
   says, rules 2 and 3. Most nits are a breach of a numbered rule, and the
   finding has to cite it.
3. Review in a session that did not write the code, for the reason that
   adversarial-review gives in rule 4.

## Not a nit

1. Anything `npm run check` already catches: formatting, lint and types. Run
   it, or trust it, and leave its subjects alone.
2. Something that breaks for a user. That is a finding, as "What counts as a
   finding" in the adversarial-review skill says. Report it first, apart from
   the nits, with what someone does and what goes wrong.

## What to look for

Go through every heading, and say at the end which had nothing.

### Words

1. Use the README's word for each thing, and the same one every time: public
   key, handle, alias, item, profile, connection, content repository. Check the
   [README](../../../README.md) and rule 2 of "Style" in the
   [writing-skills skill](../writing-skills/SKILL.md).
2. Text in the app, in commands and in errors that a user would not
   understand, or that says something other than what happened.
3. A typing mistake, in code, a comment, a test name or a document.

### Names

1. A name that says more, less or something other than what the code does: a
   `get` that writes, a `check` that also repairs, a list named as one item.
   Read the body of each function that is new or renamed, and compare it
   with the name, not with the comment above it: the comment can be wrong too.
2. A test whose name claims what its body does not check.

### Comments

1. A comment that repeats the code below it.
2. A comment that no longer matches the code: a parameter that is gone, a
   number that changed, a file that moved.
3. A comment that tells history: what the code used to do, or why it changed.
   Git has that, as "No history" in the writing-skills skill says.

### Code that is not needed

1. An export that nothing imports. Find callers with `grep -rn`.
2. A check that cannot fail, because a caller or a type already rules it out.
3. A helper that exists elsewhere already. Search `src/` and `app/` for the
   same work under another name, and cite the one to use.

### Rules of the skills

1. Check each changed file against each numbered rule of the skills the
   [table](../README.md) gives for it. A small breach is a nit. One that harms a
   user is a finding, as in "Not a nit".

### Documents

1. A list, a table, a link or an example that the change made wrong: a row
   for a file that was renamed, a count that changed, a link to a heading that
   is gone.
2. Something the change added that a table should list and does not, such as
   a skill in [.claude/skills/README.md](../README.md) or a verb in the README.

## Each nit

1. Give the file and the line, the text that is there, and the exact text to
   put in its place, so that the user can paste it. "Rename this" is not a
   nit. "`loadFor` → `connectionFor`" is.
2. Give its source: the skill and the rule number, or the file that does the
   same thing the other way. The source is what makes a nit more than taste.
3. The same nit in many places is one nit, with the list of places.
   Two nits on one line are two nits, each under its own heading. A fix that
   is buried in another nit is easy to miss.
4. When a nit would come back, propose a rule in place of finding it again by
   hand: an ESLint rule in `eslint.config.js` when a tool can see it, or a
   rule in a skill, named by its section.

## Taste

1. A nit with no source is taste. Mark it "taste".
2. Report at most five, the ones that most help a reader, so that they do not
   bury the rest.

## The report

1. Put first any finding that breaks something, under its own heading, as
   "Not a nit" says.
2. Then the nits, grouped by the headings of "What to look for", then taste.
   Nits have no levels.
3. End with what was reviewed, and which headings had nothing.
4. Change nothing until the user has chosen. Take the nits they choose, in one
   commit. Write no file in `docs/issues/` for a nit, and drop those the user does
   not take.
