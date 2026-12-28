# Commit only when publishing

Saving a post, a reply or anything else commits it in `me/` at once, and a
publish pushes those commits. The history on a git host then shows when each
thing was saved, as well as when it was published. The
[private memory](../done/private-memory.md) is committed only by a publish,
so that its history says nothing more than when the person published.
Whether everything should be done that way is open.

## Open questions

1. What it would hide. Each item already carries the signed time it was
   made, so for a public item the commit says little more.
2. What tells saved work from published work then. Today it is the commits
   that were not pushed, as "Commits that were not pushed" in the
   [commands skill](../../../.claude/skills/commands/SKILL.md) says.
3. What protects saved work that is not committed, and what a publish builds
   the index from, which today is what is committed and never the tree.
