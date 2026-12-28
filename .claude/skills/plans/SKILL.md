---
name: plans
description: Read this when you add, plan, start or finish a piece of work, write down something that is wrong, or touch anything in `docs/plans/` or `docs/issues/`.
---

# Plans

Work that is not done yet lives in `docs/plans/`, one file per piece of work. The
folder a file is in says how far along it is.

```
docs/plans/
  todo/     stubs: work we know we want, not yet thought through
  ready/    implementable plans: someone could build it from the file alone
  reviews/  reviews needed: work that only checks what is built or designed
  done/     finished work, with what was built
```

## Files

1. Name a plan after the work, in lowercase with hyphens, such as
   `connect.md`. Keep the name when the file moves between folders, so
   `git log --follow` shows its whole life.
2. Move a plan with `git mv`. Do not copy it.
3. One piece of work for each file. If a plan grows two independent parts,
   split it into two plans.
4. The roadmap on the site shows each plan's title and its first paragraph,
   as the [site skill](../site/SKILL.md) says. Write that paragraph, the
   one under the title in a stub and under "Goal" in a plan, so that it
   says what the work is to someone who has read nothing else.

## Order

1. When a plan cannot be built until another is, put a line straight under
   its title: `After: front-end-state, verbs`. Then
   `grep -r '^After:' docs/plans/` shows the order, and nobody has to read every
   plan to find it.
2. Name each plan by its file name, with no link and no `.md`. The name
   stays when the file moves between folders, and a link would break.
3. Name only a plan that has to be built first: building in the other
   order would make this plan wrong or impossible. Do not name a plan this
   one only mentions, or one that is merely better done first.
4. Say why in the plan's own text, as
   [themes](../../../docs/plans/done/themes.md) does. The line says what, and the
   reader still needs the reason.
5. Leave the line out when a plan waits on nothing. A stub and a ready plan
   both take the line, and either can name a plan in either folder.
6. Do not start building a plan while its `After:` line names anything.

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

## A review, in `reviews/`

1. A plan whose work is only to review something goes here, whether it is a
   stub or ready. Name it after what is reviewed, such as
   `group-votes-review.md`. It moves to `done/` like any other plan.
2. No plan waits for a review. Do not name one in an `After:` line, and do not
   write a step that stops until somebody has reviewed the work. Build the
   whole plan, and add the review here.
3. Say in the review what a fault would cost once people use the work, such as
   a format that cannot change after it is published. That is what decides
   which review to do first.

## An issue, in `docs/issues/open/`

An issue says that something which is built does the wrong thing. New work is
a stub or a plan, and never an issue. The roadmap does not show issues.

1. Write one file for each fault, named after what goes wrong, such as
   `typed-text-lost.md`. Low ones in one part of the code can share a file.
2. Under the title, put `Level:` with high, medium or low, as "The report" in
   the [adversarial-review skill](../adversarial-review/SKILL.md) defines
   them, and `Confirmed:` with yes when someone who did not find it has seen
   it happen, and no until then.
3. Then write "Where", "What happens", "How to see it" and "What should
   happen". A list of low ones needs only the first two.
4. When a fix needs design, write a plan for it, and name it in the issue with
   a line `Plan: update-app`. One plan can fix several issues. A small fix
   needs no plan.
5. Put `Hold: until fixed` on one that another person could use against a
   user, whatever its level. Leave the file, and the plan it names, out of
   every commit until the fix is in the same pull request. This repository is
   public. An accident that nobody else can cause is not held, so that users
   are warned. `grep -rl '^Hold:' docs/issues/` lists those that are.
6. Fix it on a branch with a test that fails without the fix. In the same
   commit, move the file to `docs/issues/fixed/` with `git mv`, take out the
   `Hold:` line, and add a "Result" that says what was changed. One that turns
   out to be wrong is deleted.

## Finishing, into `done/`

1. Move the plan to `done/` in the same commit as the work that finishes it.
2. Add a "Result" section at the end: what was built, the files it touched,
   and anything that differs from the plan, with the reason. Leave the rest
   of the plan as it was, so the two can be compared.
3. Take the plan's name out of every `After:` line that has it, and
   remove a line that is left empty. An `After:` line then names only what
   is still waiting.
4. Add a stub to `todo/` for anything the work left for later.
5. A done plan is a record, and it is the one place where history belongs.
   The README and the skills still describe only what is true now.
