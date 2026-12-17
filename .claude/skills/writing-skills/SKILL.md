---
name: writing-skills
description: Read this when you write, edit, split or delete a skill in `.claude/skills/`.
---

# Writing skills

## Scope

1. One subject for each skill. A skill is `.claude/skills/<name>/SKILL.md`,
   where the name is the subject in lowercase with hyphens.
2. Start the file with frontmatter: `name`, the directory's name, and
   `description`, one sentence beginning "Read this when" that says which
   files or tasks the skill covers. Claude Code decides from the description
   alone whether to load the skill, so name the files and tasks plainly.
3. Add `disable-model-invocation: true` to a skill that only the user may
   start, such as a review that is slow or costly. Claude Code then never
   loads it by itself, and the user starts it with `/<name>`. Its
   description begins "Runs only when the user asks for it with `/<name>`",
   then says what it does.
4. After the frontmatter, give a title, then the rules.
5. Keep a skill under about 150 lines. If it grows past that, it covers two
   subjects. Split it.
6. Add the skill to the table in [.claude/skills/README.md](../README.md).

## Content

1. Write rules. Each rule says what to do or what not to do, in the present
   tense, as an instruction: "Sign the exact bytes of the file."
2. Give the reason with the rule, in a sentence or two. A reader who knows
   the reason can handle a case the rule did not foresee.
3. Describe the code as it is now. If something is planned but not written,
   put it under a heading that says "Not built yet", and nowhere else.
4. Point at real files by path. Prefer a short example from this codebase to
   an invented one.
5. Do not repeat the README or the format. Link to the section instead.
   Links are relative to the skill's own file, so the README is
   `../../../README.md`.

## No history

A skill says what is true now and why. It does not say how we got here.

1. Leave out who decided something, when, and what the code used to do.
   Git has the history.
2. Do not write "we decided", "originally", "previously", "after discussion"
   or "it turned out".
3. A rejected option belongs in a skill only as a rule against it, with the
   reason: "Do not use the signing key for encryption. An encryption key has
   to be replaceable, and the public key cannot change."
4. When a rule changes, rewrite it in place. Do not leave the old rule beside
   it with a note.

## Style

1. Use numbered lists, not bullets, so a rule can be cited by number.
2. Use the same word for the same thing every time, and use the README's
   words: public key, handle, alias, item, profile, connection, content
   repository.
3. When an example needs people, use `facetcounter-test`, `brianKantor`
   and `philLapsley`, the users the simulations and the walkthrough run as,
   and not Alice and Bob. An example then matches what a reader sees when they
   run the app.
4. Write full sentences. Put names of files, headers, commands and values in
   backticks.
5. Use "must" and "never" only for rules whose breach is a security or data
   loss bug. Everything else is a plain instruction.

## Upkeep

1. Change the skill in the same commit as the code it describes.
2. Delete a rule when the code no longer needs it. A stale rule is worse
   than a missing one.
