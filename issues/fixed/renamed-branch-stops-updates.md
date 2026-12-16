# A renamed default branch stops updates with no warning

Level: medium
Confirmed: yes

## Where

`update` in `src/git.ts`.

## What happens

When a connection renames its default branch and deletes the old one, the
fetch removes the upstream, and `update` returns as if the repository were
empty. The old content stays, the time of the fetch is new, and there is no
warning.

## How to see it

1. In a connection's repository, rename `main` to `trunk`, make it the default
   and publish something new.
2. Fetch. The new content does not come, and nothing says why.

## What should happen

The fetch follows the new default branch, or warns.

## Result

`update` in `src/git.ts` now asks for the default branch as it is at that
moment, in the same fetch, and resets the copy to it. It also follows when the
old branch is still there. A repository that had content and has no default
branch any more is a warning on that connection, and its copy stays. The tests
are in `test/gitfaults.test.ts`.
