# Marks on the tabs for what a fetch brought

After a fetch, nothing says which of "Posts", "Votes", "Messages", "Photos",
"Offers", "Events" and "Connections" has something you have not seen, so you
open each one to find out. A mark on a tab would say that the fetch brought
something there.

## Decided

1. A connection has its last successful fetch as a property, and the marks go
   by it: what that fetch brought from them is new.
2. `fetchedAt` in `ConnectionView` is not that yet. `lastFetch` in
   `src/connections.ts` reads it from the time of a file in the copy, so it
   is when a fetch was last tried or the copy was made, and a fetch that
   failed can move it.
3. An item is new when the time it gives for when it was made is after the
   successful fetch before the last one from that connection. So the property
   holds two times: the last successful fetch, and the one before it.
4. This is the simple test, chosen knowing what it misses: a post that was
   written before your last fetch and published after it, and everything from
   someone you have just started to follow. A clock that is wrong, or a time
   written on purpose, also marks wrongly, which costs nothing but a mark.
5. It needs nothing from git, so it is the same for a copy that is a git
   repository and one that is not.
6. Your own posts are not marked, since a fetch does not bring them.

## Open questions

1. Where the property is kept. It is about this computer and is never
   published, so it is not in the profile.
2. Whether it is the last fetch that reached them, or the last one that
   brought something.
3. Whether a reply, a reaction, a vote cast or a change to an event marks its
   tab, or only a new thread does. On "Connections", whether it is a changed
   profile, someone who moved, or one who could not be reached.
4. Whether the mark is a dot or a count.
5. Whether opening a tab takes its mark away, or it stays until the next
   fetch.
6. Whether the new things are marked on the page too, so that you can find
   them once the tab is open.
7. Whether what you fetch by pressing a link counts.
8. What a screen reader is told, and when.
