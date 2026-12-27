# Marks on the tabs for what a fetch brought

After: private-memory

## Goal

After a fetch, a dot on "Posts", "Votes", "Messages", "Photos", "Offers" or
"Events", and on the link to "Connections", says that the fetch brought
something there that the user has not looked at. Until now nothing said
which had something new, so the user opened each one to find out.

## Design

The times the marks go by are kept in the private memory that
[private-memory](private-memory.md) adds, which is why that plan is built
first. It already records, for each connection, the time of the last fetch
that brought something and of the one before it.

### What is decided

1. A connection has, as a property, the time of the last fetch that brought
   something from it, and of the one before that. The marks go by them: what
   that fetch brought from them is new.
2. `fetchedAt` in `ConnectionView` is not that yet. `lastFetch` in
   `src/connections.ts` reads it from the time of a file in the copy, so it
   is when a fetch was last tried or the copy was made, and a fetch that
   failed can move it.
3. An item is new when the time it gives for when it was made is after the
   fetch before the last one that brought something from that connection.
4. Only a fetch that brought something moves the two times. One that reached
   them and brought nothing changes nothing, so pressing "Fetch" twice does
   not take the marks away.
5. This is the simple test, chosen knowing what it misses: a post that was
   written before your last fetch and published after it, and everything from
   someone you have just started to follow. A clock that is wrong, or a time
   written on purpose, also marks wrongly, which costs nothing but a mark.
6. It needs nothing from git, so it is the same for a copy that is a git
   repository and one that is not.
7. Your own posts are not marked, since a fetch does not bring them.
8. The two times are kept in the private memory, and nowhere else.
9. Everything a fetch brought marks the tab that shows it: a new thread, a
   reply, a reaction, a vote cast and a changed event. On "Connections", a
   changed profile and someone who moved mark it, by the time the profile
   says it was updated.
10. The mark is a dot, not a count.
11. Opening a tab takes its mark away. The mark comes back when a later fetch
    brings something there.
12. Nothing is marked on the page itself. Only the tab has a mark.
13. What you fetch by pressing a link does not count. Only a fetch of the
    connection moves the times.
14. The name of a marked tab has hidden text for a screen reader, so that it
    reads "Posts, new". Nothing is announced when the mark appears, because
    the foot of the left column already announces the fetch.
15. Someone who could not be reached does not mark "Connections". The mark
    means that a fetch brought something, and nothing else. The failed fetch
    is reported at the foot of the left column and on that connection's row.

### How it is built

1. `ConnectionView` gains the two times from the private memory, beside
   `fetchedAt`, which stays as it is. `connection list` prints the time of
   the last fetch that brought something.
2. The page works the marks out from what it has already loaded: the views
   of each page and the two times of each connection. One function takes
   those and gives the set of marked tabs, and `app/web/Tabs.tsx` draws
   them.
3. The time of a thing is the time of its newest version, so that a changed
   event counts. For a profile it is `updated`.
4. "Connections" is a tab only while its page is open. Its mark is on the
   link at the top of the connections, which is always there.
5. That a tab was opened is kept in the private memory, as the time it was
   last opened, since what is read and unread belongs there. A tab is marked
   when something on it is new by the test above and came with a fetch after
   that time. Opening a marked tab writes the time. Opening one that has no
   mark writes nothing.
6. The dot is drawn in CSS and has no text. The name of a marked tab has
   hidden text, ", new", as the
   [accessibility skill](../../.claude/skills/accessibility/SKILL.md) says to
   hide text.

## Steps

1. The two times in `ConnectionView` and in what `connection list` prints.
2. The time each tab was last opened, in the private memory, through
   `memory set`.
3. The function that gives the marked tabs, with its tests.
4. The dot and the hidden text in `app/web/Tabs.tsx`, on the link to
   "Connections", and in `app/web/style.css`.
5. Scenario 52 in `docs/walkthrough.md` and `scripts/walkthrough.ts`.
6. The README and the skills, as "Docs and skills" lists.

## Tests

1. A post made after the fetch before the last marks "Posts". One made
   before it does not.
2. A reply, a reaction, a vote cast, a new photo, a new offer, a message and
   a changed event each mark the tab that shows them, and no other.
3. A changed profile and someone who moved mark the link to "Connections".
   Someone who could not be reached does not.
4. The user's own post marks nothing.
5. A fetch that brought nothing leaves every mark as it was.
6. Opening a marked tab takes its mark away, and it stays away after a
   reload. A later fetch that brings something there marks it again.
7. A fetch from pressing a link moves no time and marks nothing.
8. A connection with no times yet marks nothing.
9. A marked tab is named "Posts, new" to a screen reader, and one without a
   mark "Posts". Nothing is announced when a mark appears.
10. Scenario 52: Brian writes a post and publishes. facetcounter-test
    fetches, sees the dot on "Posts" and on no other tab, opens "Posts", and
    the dot is gone.

## Docs and skills

1. README: where it describes the tabs and "Fetch", what the dot means, what
   it misses, and that opening the tab takes it away.
2. `docs/walkthrough.md`: scenario 52 and its row.
3. The `connections` skill: the two times, and that `fetchedAt` is not
   them.
4. The `ui` skill, if it lists what a dot means.

## Done when

1. Scenario 52 passes.
2. `npm run check` passes.
