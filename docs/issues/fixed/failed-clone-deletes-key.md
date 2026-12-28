# A clone that fails deletes a key made while it ran

Level: high
Confirmed: yes

## Where

`initRepository` in `src/own/repository.ts`.

## What happens

`claimDir` looks at `me/` once, before the clone. Git makes `me/.git` at once,
so while the clone runs the status is already `no-key`, and the setup page
offers to create an identity. If the clone then fails, the cleanup deletes all
of `me/`, with the new key and profile. Two `repository init` at once can also
delete each other's work.

## How to see it

1. Set `GIT_SSH_COMMAND` to a script that sleeps for 6 seconds and then fails,
   and start the app with an empty `me/`.
2. Send `repository init` with an `ssh://` address.
3. After 2 seconds, send `identity create` and `identity set`. Both work.
4. When the clone fails, `me/` is gone.

## What should happen

A key is never deleted. Cloning beside `me/` and renaming it into place at the
end would do it. A lock in git's directory cannot, because there is none yet.

## Result

`initRepository` clones into a directory beside `me/` whose name starts with
`.incoming-`, and renames it to `me/` when the clone is complete and checked.
Until then there is no repository, so `identity create` is refused. The rename
fails when `me/` holds anything, and what is there stays. Of two clones of one
repository at once, the first to end is kept and both succeed. Changed in
`src/own/repository.ts`, with tests in `test/slowclone.test.ts`.

A program killed during a clone leaves its `.incoming-` directory. It holds
only what is public and can be deleted. This repository ignores one beside the
default `me/`.
