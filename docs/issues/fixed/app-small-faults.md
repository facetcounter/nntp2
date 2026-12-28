# Small faults in the app

Level: low
Confirmed: yes

## Where

`app/web/`.

## What happens

1. When a reply has been saved, the focus jumps to the "Reply" button, even if
   the user has started to type elsewhere (`focus.ts`, `usePanelFocus`).
2. On a slow page, a double click on "Post" makes two posts (`useCompose.ts`).
   With the processor slowed 6 times, clicks 30 to 90 ms apart did it.
3. An edit that was opened on version 1 replaces version 2 with no warning
   (`itemEdit` in `src/verbs/item.ts`). Version 2 stays on disk.
4. A handle typed during setup is lost after a look at "Settings"
   (`App.tsx`).
5. "This browser could not make it smaller." is not read out (`Images.tsx`).
   Rule 4 of the accessibility skill asks for `ErrorText`.
6. No test fails when the focus does not move after "Upgrade".
7. After "Hide ghosts" under a post, the stand-in for a reply that "Look for it"
   found is back, and "The reply was found, and is in its place." still stands
   under it (`looked` in `Thread.tsx`). The walkthrough's scenario 36 shows it.
8. The app has no icon, so the browser tab shows its default one
   (`app/web/index.html` has no `<link rel="icon">`). It should have the
   site's, `site/public/favicon.svg`: "n2" in pink on black.

## Result

Each has a test that failed before the fix.

1. `usePanelFocus` gives the focus back to the button only when what had it is
   gone or hidden. Someone who is typing elsewhere keeps their place.
2. `useCompose` drops a press on "Post" from the moment one is sent until the
   page is drawn again after the answer.
3. `item edit` refuses when the reference names a version and there is a newer
   one. The app sends the version that the form was opened on, keeps the form
   open, and reads the newer version, so that "Cancel" shows it.
4. The setup step is hidden while "Settings" shows, and not taken out.
5. It is an `ErrorText`.
6. The button was `disabled` while it ran, and the second press in the test then
   gave the focus to the page by itself. It is `aria-disabled` now, as rule 5 of
   the accessibility skill says, and the test fails when the focus does not move.
7. `Thread` forgets what a lookup said once the reply is gone from its place.
8. The app has a copy of the site's icon in `app/web/public/`, and
   `test/server.test.ts` checks that the two are the same.
