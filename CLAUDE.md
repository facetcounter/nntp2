# nntp2

`README.md` says what nntp2 is and how it is arranged. `docs/format.md`
defines the file format. `.claude/skills/` holds the guidelines for working on
each subject. `plans/` holds the work that is not done yet.

1. Before changing code, read the skill for that subject. The list is in
   `.claude/skills/README.md`.
2. When a change makes a skill wrong, fix the skill in the same change.
3. When you write or edit a skill, follow the `writing-skills` skill.
4. Before starting a piece of work, find or write its plan in `plans/`, and
   follow the `plans` skill.
5. Run `npm run check` before calling a change done. Tool versions come from
   `mise.toml`.
6. Never commit to `main`. Work on a branch, in a worktree when other work
   runs at the same time, and follow the `branches-and-worktrees` skill.
