# Session log

Keep a list of everything the app did since it started, such as each fetch,
publish and save and how it came out, and let the user open it from a "log"
link beside "Nothing is running" at the foot of the left column. Today
`app/web/operations.ts` keeps what is running and the last three that ended,
so a failure is gone after three more things have happened, and a reload
empties the list.

## Open questions

1. Where the list is kept: in the page, where a reload loses it, or in the
   server, where every tab sees one list and it lasts until the app stops?
2. Whether it holds only what the user started in the page, or also what the
   server did by itself, such as the fetch after a publish with "at once"
   chosen, and what a command in a terminal did.
3. How much of a failure it keeps: the sentence the page showed, or also what
   git said, which can hold a path or an address.
4. Whether it is ever written to disk, and if so where, since it says whom the
   user read and when.
5. How long the list may grow, and whether the user can empty it.
6. Whether a line can be dismissed from the three at the foot, or only ages
   out as now.
