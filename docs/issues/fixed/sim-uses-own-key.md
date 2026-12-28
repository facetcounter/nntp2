# `npm run sim` signs as you in a simulated user's repository

Level: medium
Confirmed: yes

## Where

`run` in `scripts/sim.sh`.

## What happens

Without `--branch`, the script sets only `NNTP2_ME_DIR` and
`NNTP2_CONNECTIONS_DIR`. If `identity.keyFile` is set in `config/local.json`,
every simulated user gets that key. Their app offers to make a profile, and
publishes it beside theirs, and then nobody new can connect to them. A
worktree made for a user of an experiment has that setting. The two variables
in the README have the same gap.

## How to see it

1. Set `identity.keyFile` to a full path in `config/local.json`.
2. Run `npm run sim -- --no-open brianKantor`, with throwaway repositories.
3. `/api/identity/show` on Brian's port gives your public key.

## What should happen

Each simulated user acts with their own key and branch.

## Result

`scripts/sim.sh` gives each simulated user `identity.key` in their own `me/`,
and no branch. The branch is cleared through `NODE_CONFIG`, because the `config`
module takes an empty `NNTP2_BRANCH` as not set. The README sets
`NNTP2_KEY_FILE` too, and warns about the branch. The test is in
`test/sim.test.ts`.
