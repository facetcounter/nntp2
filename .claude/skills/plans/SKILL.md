---
name: plans
description: Read this when you add, plan, start or finish a piece of work, or touch anything in `plans/`.
---

# Plans

Work that is not done yet lives in `plans/`, one file per piece of work. The
folder a file is in says how far along it is.

```
plans/
  todo/     stubs: work we know we want, not yet thought through
  ready/    implementable plans: someone could build it from the file alone
  done/     finished work, with what was built
```

## Files

1. Name a plan after the work, in lowercase with hyphens, such as
   `friend-add.md`. Keep the name when the file moves between folders, so
   `git log --follow` shows its whole life.
2. Move a plan with `git mv`. Do not copy it.
3. One piece of work for each file. If a plan grows two independent parts,
   split it into two plans.

## A stub, in `todo/`

1. Start with a title, then one or two sentences on what it is and why we
   want it.
2. List what is not decided yet under "Open questions", if anything is.
3. That is all. Do not design in a stub. A stub is cheap, so add one
   whenever a piece of work comes up and is not going to be done now.

## A plan, in `ready/`

A plan is ready when someone who has read the README and the skills could
build it without asking anything. It has these sections, in this order:

1. **Goal.** What the user can do when it is done.
2. **Design.** Link to the README or `docs/format.md` for anything they
   already say, and write here only what they do not. If the work changes
   the design, change the README or the format in the same commit as the
   plan, so the plan never disagrees with them.
3. **Steps.** A numbered list, each small enough to check on its own.
4. **Tests.** What the tests show when it works, including failure cases.
5. **Docs and skills.** Which README sections, format sections and skills
   change.
6. **Done when.** How to tell, such as a command or a click that now works,
   and `npm run check` passing.

Ask the user before moving a plan from `todo/` to `ready/` when the open
questions need their decision. Do not start building a plan that is still
in `todo/`.

## Finishing, into `done/`

1. Move the plan to `done/` in the same commit as the work that finishes it.
2. Add a "Result" section at the end: what was built, the files it touched,
   and anything that differs from the plan, with the reason. Leave the rest
   of the plan as it was, so the two can be compared.
3. Add a stub to `todo/` for anything the work left for later.
4. A done plan is a record, and it is the one place where history belongs.
   The README and the skills still describe only what is true now.
