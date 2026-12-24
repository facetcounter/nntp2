# Updating gives the version the app last saw, which can be days old

Level: medium
Confirmed: no

## Where

`appState` in `src/update.ts`, and `useCheckForUpdate` and `checkQuietly` in
`app/web/queries.ts`, at e63ec34.

## What happens

The app offers the newest version it knew of when it last looked, and reads
only the disk to say so. It looks when the user presses "Check for updates",
and along with a fetch. Someone who opens the app and updates without doing
either gets the version from the last look, however old that is. Nothing says
that there may be a newer one, and the page then says the app is up to date
until something looks again.

This happened on 22 December 2026. The app had last looked on 20 December.
Updating moved it to the version of that day, which was 74 commits behind
`main`, and it still had the look from before the UI revamp.

## How to see it

1. Have a copy of nntp2 that is behind `main` and last fetched before the
   newest commits were pushed.
2. Open the app and update, without fetching and without pressing "Check for
   updates".
3. The app restarts on the older version, and offers nothing more.

## What should happen

The app looks for a new version when it opens, so that what it offers is the
newest. The user still gets exactly the version they were shown: that rule is
there because new code can read the key file, and it does not change.

## Result

1. The app looks for a new version once each time its page loads, in
   `app/web/main.tsx`, with the same quiet check that a fetch makes. One that
   fails, as with no network, shows no error and leaves what was known.
2. This reverses a choice in the plan `update-app`, which did not look when the
   app opens because that tells the host each time someone opens it. The
   README now says that it does, and the app skill has the new rule.
3. An update still gets only the commit that the user was shown.

The test is in `app/web/main.test.tsx`.
