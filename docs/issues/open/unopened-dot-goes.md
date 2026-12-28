# A dot on a tab goes before the tab was opened

Level: low
Confirmed: no

## Where

`markedPages` in `app/web/marks.ts`, and the two times for each connection,
`last` and `before`, that `noteFetched` in `src/connections.ts` keeps in the
private memory.

## What happens

The dot says that a fetch brought something the user has not looked at. It goes
when a later fetch brings something else from the same person, though the tab
was never opened.

Something is new when it was made after `before`, the fetch before the last one
that brought something from that person. The memory has only these two times for
each connection. The next fetch that brings something moves `before` on, past
what the dot was for.

## How to see it

1. Phil publishes a post. Brian, who follows Phil and is on "Photos", presses
   "Fetch". "Posts" has a dot.
2. Brian does not open "Posts". Phil votes and publishes, and Brian presses
   "Fetch" again.
3. "Votes" has a dot, and "Posts" has none. Brian has not seen the post.

## What should happen

The dot stays on "Posts" until Brian opens it. Two ways, and which is right is not
decided:

1. The memory keeps more than two times for each connection.
2. The memory keeps the marks themselves, each until its tab is opened.
