---
name: moving
description: Read this when you change how a user moves their repository, in `src/own/move.ts`, `src/own/place.ts`, `src/own/places/` or `src/moving.ts`, how nntp2 follows someone whose repository has another address now, in `moveConnection` and `whereElse` in `src/connections.ts` or `app/web/Follow.tsx`, `sameAddress` in `src/githubaddress.ts`, or the `location` header of a profile.
---

# Moving

How a profile says that its owner moved, and what a reader must do, is under
"Moving" in the [format](../../../docs/format.md#moving).

## Following someone

1. Never call an address from anyone's profile unless the user asked for that
   one. `moved` and `elsewhere` in `ConnectionView` are offers, worked out from
   the copies on disk and stored nowhere. Reading one tells a host that the
   user did not choose who is reading.
2. `moveConnection` is the one place that changes the address in a line, through
   `moveOwnConnection`, and only when the user asks. The line is the user's own
   public statement. Keep every other part of it.
3. Read such an address with `httpsOnly`, as a ghost's is. `moveConnection`
   looks for the address in every profile that is here, and not at how it got
   it: a command that the user copies from a page or a terminal gives a
   stranger's address as if it was typed.
4. Check the copy before the line changes: one valid profile, for the key in the
   line, not older than the one here. Compare `updated` as moments. Otherwise a
   host could bring back an old profile.
5. When the person does not name the address themselves, change nothing and give
   `question`. Anyone can keep a copy of what they signed, so a valid signature
   does not show where they publish.
6. Change the line first and the copy after it. If the second step fails, the
   next fetch sees that they differ and makes the copy again. The other way
   round, it would go back to the old address.
7. Compare addresses with `sameAddress` in `src/githubaddress.ts`. Pass one
   through `readingAddress` before it goes in the line, and through `shellWord`
   before it goes in a command to copy.
8. Give `elsewhere` only when a fetch failed. Someone who can be read says
   themselves where they publish.

## A place

1. A place is where the user publishes: a remote of `me/`, `origin` now and
   `nntp2-before-move` while a move lasts, or the place a move goes to before
   it is one. `src/own/places/` has a file for each kind, `git.ts` and
   `files.ts`, and each gives the functions of `Place` in `kind.ts`:
   `address`, `holds`, `send`, `finish`, `sent`, `check` and `left`.
2. Get one with `placeOf` for a remote, or `placeAt` for one that is not a
   remote yet, both in `kind.ts`. Nothing outside `src/own/places/` asks what
   kind a place is, and `test/moveplaces.test.ts` checks `move.ts` and
   `place.ts` for it. A kind that comes later adds its file and changes
   nothing in the move.
3. Keep a target's settings on the remote they belong to. `keepBeforeMove` in
   `src/git.ts` copies every `nntp2-` setting of `origin` with its address,
   and removing the remote removes them.
4. `holds` of a static host reads only the index of the user's own tree. The
   rest of the place can be someone's site, and is never "something else".
   Ask the old place with `holds(false)`, which reads only the branch of a git
   repository: another branch there can be of another checkout of the user's.
5. An upload to a place that is not `origin` goes through `UploadTo` in
   `src/own/upload.ts`, whose `known` says which commit of `me/` an index
   there is of. An upload to `origin` keeps its own, stricter rule.

## Moving the user's own repository

1. Send to the new place only the commit that was last published, from
   `publishedBase`, and never `HEAD`. A commit that was never pushed may hold
   what the user does not want public.
2. Change nothing in `me/` before the new place was read again with no sign-in
   and has that commit. A private repository, or a wrong address, would otherwise
   lose every reader.
3. Keep the old place first, as the remote `nntp2-before-move`, then change
   `origin`, then sign the profile. Each step can be the last one before a crash,
   and running the same move again goes on from there. Store no other record of
   a move.
4. Send to `origin` first and to the old place after it. A failure at the old
   place is a warning and `moving.behind`, and never fails the publish: its host
   may be the reason for the move.
5. Only the user ends a move. The tool cannot know who still reads the old place,
   so it sets no time limit, and asks when it knows of someone.
6. Never post a reminder. `reminder` is what a post starts as, and the user posts
   and publishes it.
7. Put words that the command and the app both say in `src/moving.ts`, which a
   browser can load. `oldPlaceNote` takes the `left` of the old place, so that
   the words for a bucket come from the place and not from a test of its kind.
8. After a move ends, name the lines of `.env` that only the old place used,
   and never delete them: the user may keep them for another place.
9. When the old place has something that is not here, get it before anything
   else, with `getPublished` in `src/own/host.ts`. The move sends only what
   is here, and would leave the rest behind.

## Leaving a shared place

1. Someone who publishes with a code from another person leaves by moving, and
   the code has to work until the move ends. The old place gets the profile
   with the new address, and without that nobody who reads it there is led on. So
   never tell the one who shares to end the code first.
2. When the code was ended during the move, `repository join` with a new code for
   the old place changes only the sign-in of `nntp2-before-move`. Keep that: the
   message about the old place tells the user to ask for a new code.

## In the app

1. `needsYou` in `app/web/Connections.tsx` decides who has "!" in the left
   column. Give it only to someone for whom the page of connections offers
   something to do, or nobody looks at it any more.
2. The "!" opens their row and starts no test: a test calls their host.
3. "Not now" over the feed lasts for a day, or until someone else has moved, with
   `useNotNow`, which the votes that wait use too. Do not go by fetches: a timer
   makes them. The "!" stays.
