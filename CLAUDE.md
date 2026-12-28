# nntp2

`README.md` says what nntp2 is and how it is arranged. `docs/format.md`
defines the file format. `.claude/skills/` holds the guidelines for working on
each subject. `docs/plans/` holds the work that is not done yet,
and `docs/issues/` holds what is known to be wrong.

1. Before changing code, read the skill for that subject. The list is in
   `.claude/skills/README.md`.
2. When a change makes a skill wrong, fix the skill in the same change.
3. When you write or edit a skill, follow the `writing-skills` skill.
4. Before starting a piece of work, find or write its plan in `docs/plans/`, and
   follow the `plans` skill.
5. Run `npm run check` before calling a change done, unless it changes only
   docs, plans or skills: those need no tests. Tool versions come from
   `mise.toml`. The tests print a dot each, and each failure in full. Read the
   output only when the exit code is not 0, and then run the file that failed
   on its own, such as `node --experimental-test-module-mocks --test
   test/feed.test.ts`, before running everything again.
6. Never commit to `main`. Work on a branch, in a worktree when other work
   runs at the same time, and follow the `branches` skill.
7. When an example, a test or a document needs people, use
   `facetcounter-test`, `brianKantor` and `philLapsley`, or Brian and Phil
   for short. They are the users the simulations and the walkthrough run as.
   Do not use Alice, Bob, Sue or other made-up names. Do not use
   `facetcounter` either: that is a real person's handle. It is also the
   GitHub account in this project's addresses, which stay as they are.
8. Never change anything in `~/work/nntp2/nntp2-facetcounter`, and never run
   the app, a command or a script there. It is the checkout the user acts
   from as themselves, with their real identity and content. Work and test
   only in the checkouts under `~/work/nntp2/nntp2-dev-context`.
