---
name: cleanup
description: Read this when the user types `/cleanup`, says "run cleanup" or "clean up", or asks which worktrees and branches can be removed. It runs `npm run work-status`, reports the result and asks before it removes anything.
---

# Cleanup

Report first, ask second, remove last. A request for a clean-up is a request
for the report, and not yet permission to remove anything.

## Report

1. Run `npm run work-status` before anything else, and pass on any directory
   the user named: `npm run work-status -- <directory>`. It deletes nothing.
   Do not work out the same facts with your own git commands.
2. If the script is missing, the checkout is behind `main`. Say so, and run it
   from a worktree that has it. It reports on every checkout from any of them.
3. Summarise every section that is not empty, in numbered lists. Name each
   branch with its pull request, and keep the notes that affect a removal,
   such as a process or a terminal open in the worktree.
4. For each item under "Unfinished" and "Needs a look", read enough of the
   work to suggest one action: finish it, open a pull request, remove it or
   leave it. Only read. Say when you cannot tell whether it is wanted.

## Ask

1. Ask with `AskUserQuestion`, so the user chooses instead of typing. Offer to
   remove everything that is safe, to choose some of it, or to remove nothing.
   Put the suggested choice first.
2. Say in the question what would be removed. The user may see only the
   question, and not the report above it.
3. Ask about each "Unfinished" or "Needs a look" item separately. Agreement to
   remove what is safe does not cover work that could be lost.
4. Do not ask when there is nothing to remove or decide. Say so and stop.

## Remove

1. Run only the commands the script printed, for what the user chose, in the
   order it printed them. The fast-forward of `main` comes first, because
   `git branch -d` compares with what is checked out.
2. Leave out `git push origin --delete`. Give it to the user to run, in a
   block that starts with `cd`, because the user is the one who pushes.
3. Never add `--force` or `-D`. Git refuses when there is work that would be
   lost. Report the refusal and go on with the rest.
4. Do not remove the worktree this session runs in, because every later
   command would fail. Give the user its commands to run from the main
   checkout.
5. Do not stop a process to free a worktree. Name it and leave that worktree
   in place.
6. Run `npm run work-status -- --no-fetch` again at the end, and say what was
   removed and what is left.

[branches-and-worktrees](../branches-and-worktrees/SKILL.md) says how branches
and worktrees are made and used.
