# Text that was typed is lost

Level: medium
Confirmed: yes

## Where

`app/web/Feed.tsx`, `useRespond.ts`, `useOwn.ts`, `useCompose.ts`,
`useMakeSmaller.ts`.

## What happens

There are three ways. Choosing a person under "Connections" takes threads
without them off the page, with any open reply or edit. What is typed while a
post, a reply or an edit is being saved is wiped when the save ends. An
image's description that is typed while "Make it smaller" runs is replaced by
the old one.

## How to see it

1. Open a reply and type. Choose a person who is not in that thread, then
   "Show all", then "Reply". The box is empty.
2. Post with four large images, and go on typing. The text is gone when the
   save ends.
3. Press "Make it smaller" and type a description before it ends.

## What should happen

Text stays until the user sends it or removes it.

## Result

1. The feed hides the threads that the chosen connections have no part in, and
   no longer takes them out of the page. An open reply or edit is still there
   after "Show all".
2. The form of a post, a reply or an edit is frozen while it is saved: its
   boxes take no typing, its other controls are off, and its button says
   "Saving…". If the save fails, it can be changed again, with everything
   still in it. Other forms are not frozen.
3. "Make it smaller" takes the description as it is when it ends.

`app/web/useLatest.ts` gives a function that has waited the values as they are
now. The tests are beside each hook in `app/web/`, and in
`app/web/Feed.test.tsx`.
