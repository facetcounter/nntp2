# Small faults in the app

Level: low
Confirmed: no

## Where

`app/web/`.

## What happens

1. When a reply has been saved, the focus jumps to the "Reply" button, even if
   the user has started to type elsewhere (`focus.ts`, `usePanelFocus`).
2. On a slow page, a double click on "Post" makes two posts (`useCompose.ts`).
   With the processor slowed 6 times, clicks 30 to 90 ms apart did it.
3. An edit that was opened on version 1 replaces version 2 with no warning
   (`itemEdit` in `src/verbs/item.ts`). Version 2 stays on disk.
4. A handle typed during setup is lost after a look at "Preferences"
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
