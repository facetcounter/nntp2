# Two profile changes at once lose one

Level: high
Plan: one-change-at-a-time
Confirmed: yes

## Where

`changeProfile` in `src/own/profile.ts`; `upgradeOwn` in `src/own/upgrade.ts`.

## What happens

A change reads the profile, changes it and writes it, with no lock. Two that
overlap both say that they worked, and only one is kept. An upgrade can erase
a connection that is added while it runs, once there is a real changeset.

## How to see it

1. Run two `nntp2 connection create` commands at the same moment, for two
   people.
2. Both exit with 0. `nntp2 connection list` shows one of them.

## What should happen

Both changes are kept.

## Result

Every change to `me/` waits for the one before it, through `changing` in
`src/own/lock.ts`, also when they come from different programs. Tests:
`test/onechange.test.ts`, and one in `test/upgrade.test.ts` for a connection
that is added during an upgrade.
