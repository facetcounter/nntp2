# Keep the latest of each preference in the private memory

When two computers have changed the private memory, nntp2 keeps the one that was
saved later, whole, and drops the other. So a choice can be undone by something
that is no choice: you pick a dark look on one computer, a fetch on another
notes what it brought and saves its own memory after that, and the light look is
back on both. Each preference should be kept by the time it was chosen.

[settings-in-memory](../done/settings-in-memory.md) does this for when to publish and the
largest private image alone. This is for all the others.

## Open questions

1. Where the time of each preference is kept. The format says that a preference is
   a string, and an older nntp2 reads and writes them all at once.
2. How taking a preference out is kept, so that going back to what it starts at is not
   undone by the other computer, which still has the old one.
3. Whether the other parts merge too: the groups you stopped reading, when each
   connection was fetched, and which news you have seen.
4. What a computer with an older nntp2 does to the times.
5. What a wrong clock does, which could make one choice win for good.
   [same-user-concurrency](same-user-concurrency.md) asks it for everything that one user does
   in several places.
