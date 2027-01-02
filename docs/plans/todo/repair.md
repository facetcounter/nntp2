# Repair

Give the user tools to put their content and their copies right when nntp2
does not do it by itself: content that an upgrade of the format did not take
forward, or took forward wrongly, content that is lost and only leaves
traces, copies of connections that are gone, and whatever else is left lying
around. Today each of these stays until someone mends it by hand in the
repository.

The user said on 2027-01-01 what it holds:

1. Recovering content that an upgrade did not bring to the new format, or did
   not bring rightly.
2. Tools that clean out what is left of lost content.
3. Pruning what is kept for connections that are gone.
4. Cleaning up in general.
5. Ending a 💀 that someone else sees beside your name, also when your own
   nntp2 finds nothing wrong and you do not know why they see it.

It is the last part of [version-1-2](version-1-2.md), and adds to
[violations](violations.md) without changing it. That plan keeps "Fixing your
own content": a fault that your own nntp2 finds, with "Fix" and
`nntp2 repository fix`. This work is for what that does not reach, and uses
it where the two meet.

## Open questions

1. What can go wrong in each of the five, as a list of cases that were seen
   or can be made, before any tool is designed.
2. Where this work meets "Fixing your own content" in
   [violations](violations.md): whether `nntp2 repository fix` is the one
   command that all of it is under, or one of several.
3. What "lost" means: a file that no longer verifies, an item whose versions
   are partly gone, a file in `files/` that nothing names, a reference to
   something that is nowhere.
4. What is kept for a connection that is gone, where, and when it is safe to
   remove: their copy, their times in the private memory, copies for groups
   and events.
5. Whether a repair only ever removes and rewrites what is the user's own,
   and what it may do to a copy of someone else's.
6. How it relates to what is there: `repository discard`, `upgradeOwn` in
   `src/own/upgrade.ts`, and the problems that `repository status` lists.
7. Whether it is one command with parts, such as `nntp2 repair`, and what the
   app shows of it.
8. How you find the cause of a 💀 that only others see. Their nntp2 may be
   newer and have a rule that yours lacks, or be another program. What they
   can tell you, such as the rule and the file, how that reaches you, and what
   your nntp2 can check or take out without knowing the rule.
9. Whether this is one plan or several. Five tools may be five plans.
