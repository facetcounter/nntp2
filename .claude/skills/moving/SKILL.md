---
name: moving
description: Read this when you change how nntp2 follows someone whose repository has another address now, in `moveConnection` and `whereElse` in `src/connections.ts`, `moveOwnConnection` in `src/own/profile.ts`, `sameAddress` in `src/githubaddress.ts`, or the `location` header of a profile.
---

# Moving

How a profile says that its owner moved, and what a reader must do, is under
"Moving" in the [format](../../../docs/format.md#moving).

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

## Not built yet

A user cannot move their own repository with nntp2, and the app does not show
that someone has moved. The steps are in
[move-host](../../../plans/ready/move-host.md).
