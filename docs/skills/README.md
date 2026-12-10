# Skills

A skill is a short guide to one subject in this codebase. Skills are written
for coding agents and are meant to be just as readable by people. The main
README says what nntp2 is. [format.md](../format.md) defines the file format.
A skill says how to work on one part of the code.

Read the skill for a subject before changing code in that subject.

| Skill                                  | Read it when you touch                              |
|----------------------------------------|-----------------------------------------------------|
| [content.md](content.md)               | Kinds of content, what a content repository holds, reading other people's content |
| [keys-and-encryption.md](keys-and-encryption.md) | Keys, signing, verifying, encryption, key files |
| [structure.md](structure.md)           | Where a file, setting or piece of state belongs; changes to the file format |

## How to write a skill

### Scope

1. One subject for each file. Name the file after the subject, in lowercase
   with hyphens.
2. Start with a title, then one line beginning "Read this when" that says
   which files or tasks the skill covers.
3. Keep a skill under about 150 lines. If it grows past that, it covers two
   subjects. Split it.
4. Add the skill to the table above.

### Content

1. Write rules. Each rule says what to do or what not to do, in the present
   tense, as an instruction: "Sign the exact bytes of the file."
2. Give the reason with the rule, in a sentence or two. A reader who knows
   the reason can handle a case the rule did not foresee.
3. Describe the code as it is now. If something is planned but not written,
   put it under a heading that says "Not built yet", and nowhere else.
4. Point at real files by path. Prefer a short example from this codebase to
   an invented one.
5. Do not repeat the README or the format. Link to the section instead.

### No history

A skill says what is true now and why. It does not say how we got here.

1. Leave out who decided something, when, and what the code used to do.
   Git has the history.
2. Do not write "we decided", "originally", "previously", "after discussion"
   or "it turned out".
3. A rejected option belongs in a skill only as a rule against it, with the
   reason: "Do not use the signing key for encryption. An encryption key has
   to be replaceable, and the userid cannot change."
4. When a rule changes, rewrite it in place. Do not leave the old rule beside
   it with a note.

### Style

1. Use numbered lists, not bullets, so a rule can be cited by number.
2. Use the same word for the same thing every time, and use the README's
   words: userid, item, profile, friend, content repository.
3. Write full sentences. Put names of files, headers, commands and values in
   backticks.
4. Use "must" and "never" only for rules whose breach is a security or data
   loss bug. Everything else is a plain instruction.

### Upkeep

1. Change the skill in the same commit as the code it describes.
2. Delete a rule when the code no longer needs it. A stale rule is worse
   than a missing one.
