# Much of what the app does when something fails or is slow has no test

Level: medium
Confirmed: yes

## Where

`app/web/`.

## What happens

All of this works today. With all of it removed at once, `npm test` still
passes, so a later change could lose it unseen.

1. An answer that refuses is an error (`call` in `api.ts`). Every test of the
   front end replaces `api.ts`, and so nothing tests it. Without it, a post
   that the server refuses looks saved, and its text is gone.
2. What a call sends: `confirm` for a publish and `name` for the removal of a
   connection (`api.ts`). Without `confirm`, the app cannot publish.
3. Eleven buttons that are disabled while their work runs: two in each of
   `Connections.tsx`, `Respond.tsx` and `Publish.tsx`, four in `Profile.tsx`
   and one in `Own.tsx`. Without it, two presses do the work twice.
4. `preventDefault` in six forms: `Compose.tsx`, `Own.tsx`, `Respond.tsx`,
   `Connections.tsx`, `FindConnection.tsx` and the profile's own form in
   `Profile.tsx`. Without it, the browser should load the page again and lose
   what was typed. Nobody has seen this in a browser.
5. Four places that show an error: reading the connections in the left column,
   finding one, creating an identity, and the status in `App.tsx`.

## How to see it

1. Remove one, and run `npm test`.

## What should happen

Each has a test that fails without it: for a button, that it is disabled until
the answer arrives, and for an error, that it is read out.
