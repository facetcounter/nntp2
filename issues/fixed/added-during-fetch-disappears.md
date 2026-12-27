# A connection added during a fetch disappears from the list

Level: medium
Confirmed: yes

## Where

`connectionPull` in `src/verbs/connection.ts`; `app/web/queries.ts`.

## What happens

A fetch reads the profile when it starts, and lists from that when it ends.
The page keeps that list. The new connection is shown under "Not in your
profile", with a note that "Fetch" deletes it, although the profile has it.

## How to see it

1. Press "Fetch" with a slow remote.
2. Add a connection before it ends.

## What should happen

The list at the end comes from the profile as it is then.

## Result

`connectionPull` in `src/verbs/connection.ts` reads the profile again when the
fetch ends. If the connections changed meanwhile, it lists them from the profile
as it is then, and keeps what the fetch found out about anyone it could not
reach. `app/web/queries.ts` did not have to change: the page shows the list that
it is given. Tests are in `test/slowpull.test.ts`.
