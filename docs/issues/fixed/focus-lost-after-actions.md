# The keyboard focus is lost after common actions

Level: medium
Confirmed: yes

## Where

`app/web/Respond.tsx`, `Publish.tsx`, `Compose.tsx`.

## What happens

The button that was pressed becomes disabled or goes away, and the focus falls
to the page. This happens with "Post", with "Fetch" and when a reaction is
taken back. It breaks rule 5 under "What everyone needs" in the accessibility
skill.

## How to see it

1. Press "Fetch" with the keyboard, and read `document.activeElement`.

## What should happen

The focus stays on the button, or goes to what took its place.

## Result

1. A button that was pressed keeps the focus while its change runs. "Fetch",
   "Post", "Reply" and a reaction are then `aria-disabled` and not `disabled`,
   and a press meanwhile does nothing. One that waits for another change is
   still `disabled`.
2. After a post is saved there is nothing to send, so the heading "New post"
   gets the focus. After the last reaction of a kind is taken back, "React"
   does. Someone who went on to something else keeps their place.
3. "Fetch" says "Fetching…" until the messages are fetched too. It was disabled
   for that long already.
4. "Publish" and "Fetch and publish" with no question, and "Try again" for a
   profile, give the focus to the summary of what is not published.

The changes are in `Compose.tsx`, `Respond.tsx`, `Publish.tsx` and `Fetch.tsx`
in `app/web/`, and in the hooks they use. The tests are in `Feed.test.tsx` and
`Publish.test.tsx` there. "Fetch" is in `Fetch.tsx`, and not in the files named
above.
