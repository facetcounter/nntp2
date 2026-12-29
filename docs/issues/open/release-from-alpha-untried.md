# A release from `alpha` has not been tried

Level: low
Confirmed: no

## Where

The `release` skill and `npm run release` in `nntp2-dev-context`, which
[release-channels](../../plans/done/release-channels.md) left to be checked by
hand.

## What happens

Nothing is known to be wrong. Version `1.0.0` came from `main`, so these
steps have only been read, and never done:

1. Making `alpha`, and a change that goes to it.
2. A release from `alpha` into `main` with a merge commit, and its minor
   number.
3. What `npm run release` prints after such a merge, and `alpha` brought up
   to `main` with it.
4. The app on `alpha`: that it shows the branch beside the number, and that
   "update" follows `alpha`.
5. The tag: that `npm run release` prints the commands for `v1.0.0` once the
   release is merged, and that they work.

## How to see it

Do the first release from `alpha` as the skill says, with a simulated user
on `alpha`, and write down what differs.

## What should happen

Each step does what the skill says. When all five have been done, delete
this file, or write an issue for the one that failed.
