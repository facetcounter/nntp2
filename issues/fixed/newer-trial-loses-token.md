# In a trial of a newer format, a token is refused or lost

Level: low
Confirmed: yes

## Where

`run` and the trap that deletes `$trial` in `scripts/sim.sh`; `startEnv` in
`src/config.ts`; `sign-in set` in `src/verbs/signin.ts`.

## What happens

`npm run sim -- --branch <name> --newer <user>` runs that user's app from a
temporary copy of the code. The copy has no `.env`, so Node loads the one of
this checkout before nntp2 starts.

1. `startEnv` then has the lines of `.env`. "Change the token" is refused, and
   says that the environment sets the token, although `.env` does.
2. A sign-in that `.env` does not have yet is written to `.env` in the copy.
   The page says that it is kept, but the copy is deleted when the script ends.

Only a user named with `--newer` is affected, which can be `me`. The `.env` of
the checkout is not changed.

## How to see it

1. Have `NNTP2_GITHUB_TOKEN` in `.env`, and no sign-in for a bucket.
2. Run `npm run sim -- --branch try-1 --newer facetcounter-test`.
3. As facetcounter-test, change the token for GitHub. It is refused.
4. Keep a key for a bucket, stop the script, and look in `.env`. The key is not
   there.

## What should happen

A trial changes and keeps a sign-in in the `.env` of the checkout it was
started from, or says before anything is typed that it cannot keep one.

## Result

1. `scripts/trial-format.ts` makes `.env` in the copy a link to the `.env` of
   the checkout, also when that file is not there yet. A change through the
   link is made to the file itself, so it stays when the copy is deleted.
2. `scripts/sim.sh` no longer gives Node that file, so `startEnv` does not
   have its lines and nntp2 may change them.

The test is in `test/sim.test.ts`.
