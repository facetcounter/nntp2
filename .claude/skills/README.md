# Skills

A skill is a short guide to one subject in this codebase. Skills are written
for coding agents and are meant to be just as readable by people. The main
[README](../../README.md) says what nntp2 is. [docs/format.md](../../docs/format.md)
defines the file format. A skill says how to work on one part of the code.

Each skill is `<name>/SKILL.md`. Claude Code loads a skill by itself when a
task matches its `description`. People can read them here.

| Skill                                              | Read it when you touch                              |
|----------------------------------------------------|-----------------------------------------------------|
| [accessibility](accessibility/SKILL.md)            | Anything a person sees, presses or types in in `app/web/`: labels, focus, messages, contrast, test ids |
| [adversarial-review](adversarial-review/SKILL.md) | Nothing: it is for finding faults in code that is already written |
| [app](app/SKILL.md)                                | The local app in `app/`: server, API, React front end |
| [branches](branches/SKILL.md)                     | Starting work, branches, commits, pull requests, keys and content in a worktree |
| [changing-the-format](changing-the-format/SKILL.md) | `docs/format.md`, `src/changesets/`, `src/own/upgrade.ts`: changing the file format, and migrating older files |
| [commands](commands/SKILL.md)                      | `src/cli.ts`, `src/own/`, `src/tree.ts`, `src/git.ts`: writing, publishing and removing content |
| [connections](connections/SKILL.md)                | `src/connections.ts`, `src/since.ts`: copies of connections, fetching, verifying, disconnecting, since when |
| [content](content/SKILL.md)                        | Kinds of content, what a content repository holds, reading other people's content |
| [crypto-review](crypto-review/SKILL.md)          | Nothing: the user asks for it with `/crypto-review`, to check keys, signing and encryption in code or a plan |
| [crypto-review-record](crypto-review-record/SKILL.md) | `docs/reviews/crypto/`: the record of a cryptography review, and the state of its findings |
| [front-end](front-end/SKILL.md)                    | React components and hooks in `app/web/`: state, tests, text, colours and themes |
| [keys-and-encryption](keys-and-encryption/SKILL.md) | Keys, signing, verifying, encryption, key files    |
| [moving](moving/SKILL.md)                         | Moving to another place of any kind, `src/own/places/`, following someone who moved, and the `location` header |
| [nit-review](nit-review/SKILL.md)                 | Nothing: the user asks for it with `/nit-review`, to find small things to tidy in code that is already written |
| [plans](plans/SKILL.md)                            | Anything in `docs/plans/` or `docs/issues/`: adding work or a fault, planning it, finishing it |
| [private-memory](private-memory/SKILL.md)          | `src/memory.ts`, `src/own/memory.ts`, `useStored`: what nntp2 remembers about its user, and the file it is in |
| [site](site/SKILL.md)                              | The pages on GitHub Pages in `site/`, and what they may say |
| [structure](structure/SKILL.md)                    | Where a file, setting or piece of state belongs; backward compatibility in alpha |
| [timestamps](timestamps/SKILL.md)                  | Any date or time: writing, comparing, sending or showing one |
| [ui](ui/SKILL.md)                                  | How a page in `app/web/` looks: layout, controls, sizes, what a colour means, `style.css` |
| [verbs](verbs/SKILL.md)                            | Anything the user can do: its name, its one definition, its command and its route |
| [web-platform](web-platform/SKILL.md)              | Dialogs, menus, forms, images, motion and colour in `app/web/`: what the browser already does |
| [writing-skills](writing-skills/SKILL.md)          | Writing or editing a skill                          |
