# A removed key file is still pushed

Level: high
Plan: key-in-commits
Confirmed: yes

## Where

`checkKeyIgnored` in `src/own/keyfile.ts`, `publish` in `src/own/publish.ts`.

## What happens

When the key file is in a commit that is not published yet, a publish refuses
and says to run `git rm --cached`. After that the next publish succeeds and
pushes the older commit, with the key in it. Committing the removal does not
help.

## How to see it

1. Commit `identity.key` in `me/` by hand, with `git add -f`.
2. Publish. It refuses.
3. Run `git rm --cached identity.key`, and publish again.
4. `git show main:identity.key` in the remote gives the secret.

## What should happen

A publish refuses while any commit it would push holds the key, and says how
to take it out.

## Result

A publish looks through every commit that it would push, and refuses while one
holds the key, under any name. It gives one command that undoes those commits
and keeps every file. It looks again just before the push, and pushes the
commit that it checked. A key that was published already gives a warning.
Changed in `src/own/keyfile.ts`, `src/own/publish.ts` and `src/git.ts`, with
tests in `test/keyincommits.test.ts`. What differs from the plan is in
[key-in-commits](../../plans/done/key-in-commits.md).
