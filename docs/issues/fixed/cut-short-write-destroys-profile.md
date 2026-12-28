# A save that is cut short destroys the profile

Level: high
Plan: one-change-at-a-time
Confirmed: yes

## Where

`writeOwnProfile` in `src/own/profile.ts`; `writeOwnItem` in
`src/own/items.ts`.

## What happens

The write empties the old file first. If it stops halfway, as with a full
disk, the profile fails verification and every verb that needs it fails.
Connections and a bio that were not published are gone. An item that is cut
short stays too, and stops every publish.

## How to see it

1. Have a profile of more than 2 KB.
2. Run `sh -c 'ulimit -f 2; exec node src/cli.ts identity set --handle
   brianKantor'`.
3. `identity show` says that the signature does not match.

## What should happen

The old profile is untouched, and a cut-off item is removed.

## Result

The profile is written beside the tree and renamed into place, by
`replaceFile` in `src/own/write.ts`, and so are `.gitignore` and images.
`writeOwnItem` deletes an item that it could not finish. Tests:
`test/onechange.test.ts`.

A program that is killed while it writes an item can still leave a cut-off
one, or an image that no post uses. The app has "Remove" beside each in the
list of what stops a publish, and the commands are `item remove` and
`file remove`.
