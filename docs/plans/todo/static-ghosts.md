# Read ghosts and people in groups from a static host

A connection who publishes on a static host can be read. Someone who is not a
connection cannot: the copies of ghosts, of people in your groups and of voters
are clones, and the lookup of a missing reply asks git. nntp2 says so when it meets one.

## Open questions

1. Where the address of such a copy is kept. For a clone it is in git's own
   settings, and `locationOf` in `src/groups.ts` relies on it.
2. Whether `ghost find` reads the whole index to find the versions of one reply.
3. How to count the ghosts that a connection there answered in the last fetch that
   brought something. A clone has the commit from before it, and these copies have no history.
