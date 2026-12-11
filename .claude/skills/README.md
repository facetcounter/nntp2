# Skills

A skill is a short guide to one subject in this codebase. Skills are written
for coding agents and are meant to be just as readable by people. The main
[README](../../README.md) says what nntp2 is. [docs/format.md](../../docs/format.md)
defines the file format. A skill says how to work on one part of the code.

Each skill is `<name>/SKILL.md`. Claude Code loads a skill by itself when a
task matches its `description`. People can read them here.

| Skill                                              | Read it when you touch                              |
|----------------------------------------------------|-----------------------------------------------------|
| [app](app/SKILL.md)                                | The local app in `app/`: server, API, React front end |
| [branches-and-worktrees](branches-and-worktrees/SKILL.md) | Starting work, branches, commits, pull requests, worktrees |
| [commands](commands/SKILL.md)                      | `src/cli.ts`, `src/store.ts`, `src/tree.ts`, `src/git.ts`, adding or changing a command |
| [connections](connections/SKILL.md)                | `src/connections.ts`: copies of connections, fetching, verifying, disconnecting |
| [content](content/SKILL.md)                        | Kinds of content, what a content repository holds, reading other people's content |
| [keys-and-encryption](keys-and-encryption/SKILL.md) | Keys, signing, verifying, encryption, key files    |
| [plans](plans/SKILL.md)                            | Anything in `plans/`: adding work, planning it, finishing it |
| [structure](structure/SKILL.md)                    | Where a file, setting or piece of state belongs; changes to the file format |
| [writing-skills](writing-skills/SKILL.md)          | Writing or editing a skill                          |
