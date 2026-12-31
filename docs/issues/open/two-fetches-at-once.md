# Two fetches at the same moment can make each other fail

Level: low
Confirmed: no
Plan: same-user-concurrency

## Where

`update` in `src/git.ts`, which `refreshConnections` in `src/connections.ts`
calls for each copy. No lock is held while a copy is fetched and reset.

## What happens

Git locks a copy while it writes there, and does not wait: the second of two
writers stops with "Unable to create … index.lock". So when two pages of the app
fetch at the same moment, or a page and `nntp2 connection pull` in a terminal,
one of them can fail for a connection. The user sees a "could not fetch" warning
beside that person until the next fetch. Nothing is lost.

It takes the same moment, which is rare by hand. With "At once" chosen, each open
page fetches on a timer of its own, so it can come more often.

## How to see it

The review of fetch-on-a-timer ran `update` alone in pairs, both on one small copy
at the same time. Of 50 updates, 1 failed with "Unable to create … index.lock".
It has not been seen in the app.

## What should happen

The second fetch of a copy waits for the first, and then goes on. The wait has to
hold between processes, because a command in a terminal can be one of the two.
`holdingLock` in `src/own/lock.ts` waits for a lock on a file, with a limit.
