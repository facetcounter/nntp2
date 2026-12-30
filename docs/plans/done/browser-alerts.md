# Alerts from the browser

## Goal

While the app is open in a browser on a desktop computer, it shows an alert
of the computer's own when a message, a reply to the user or an invitation
arrives, and the title of the tab counts what is new. Until now the user
learned of it only by looking at the page, so a tab in the background said
nothing.

This does not wait for [fetch-on-a-timer](fetch-on-a-timer.md), and is built beside it: an alert
follows any fetch that ends while the page is hidden, whatever started it.
Until the timer is merged that is a fetch the user pressed before they looked
away, so alerts are of little use without it.

## Design

### What gets an alert

1. A message in a group, a reply to something the user wrote, and an
   invitation to a private event. Nothing else: a post, a vote, a photo, an
   offer or a reaction shows only as the dot on its tab.
2. There is one choice, on or off. The user does not choose among kinds.
3. Only what a fetch of this page brought gets one, compared with what the
   page had before that fetch. What was already there when the page opened
   never does.

### What it says

1. The name of the person and the kind: "Message from Brian", "Phil replied
   to you", "Brian invited you to an event". The name is `connectionName`.
2. Never the words of anything, public or private, and never the title of a
   group or an event. An alert is on a screen that others may see.
3. When one fetch brings several, there is one alert that counts them: "3 new
   messages", or "2 new messages and 1 reply".
4. An alert replaces the one before it, with the same `tag`, so that they do
   not pile up.

### When

1. Only while the page is hidden or its window is not in front. With the page
   in front, the dots on the tabs are enough.
2. With every page closed, nothing alerts. That waits for `desktop-app`.

### Permission

1. The app never asks the browser by itself. "Settings" has a section
   "Alerts" with one choice, "Alert me when a message, a reply or an
   invitation arrives while the app is in the background". Choosing it is
   what asks the browser.
2. The choice is kept in this browser, with `useKept`, and not in the private
   memory: the permission is the browser's, so it differs from one computer
   to the next.
3. When the browser has refused, the choice is off and cannot be chosen, and
   a line says that the browser blocks alerts for this page and that its
   settings for the site undo that.
4. Where the browser has no `Notification`, as on most phones, the section is
   left out. Nothing else tells a phone from a desktop.

### Pressing one

It brings the tab to the front and opens "Messages", the thread that was
replied to, or "Events". An alert for several kinds opens the first of them
in that order.

### The title of the tab

1. The title is "(2) nntp2" while two tabs of the app have a dot, and "nntp2"
   when none has. It counts the pages from `markedPages`, so it agrees with
   the dots and goes when they do.
2. It is there for everyone, with alerts on or off, so someone who refuses
   alerts still sees it on a tab in the background.

## Steps

1. `app/web/arrived.ts`: a function without React that, from the groups,
   the feed and the events before and after a fetch, gives what arrived for
   the user: messages not theirs, replies whose parent is theirs, and
   invitations that were not there. With tests.
2. `app/web/alertText.ts`: the words for what arrived, and the page that
   pressing opens. With tests.
3. `app/web/useAlerts.ts`: the choice, the permission and its three states,
   and showing an alert when a fetch ends while the page is hidden.
   `App.tsx` calls it once.
4. `Alerts` in `app/web/Preferences.tsx`.
5. `app/web/useTabTitle.ts`, called once in `App.tsx`.

## Tests

1. `arrived.test.ts`: each of the three kinds is found; the user's own
   message, a reply to someone else, a post and a reaction are not; nothing
   is found when there is no state from before.
2. `alertText.test.ts`: one of each kind, several of one, several kinds; no
   text ever holds a word of the item or a title.
3. `useAlerts.test.tsx`, with a `Notification` made for the test: none while
   the page is in front, none with the choice off, one when hidden; choosing
   asks for permission; a refusal turns the choice off and shows the line;
   no section without `Notification`.
4. `useTabTitle.test.tsx`: the count follows the dots.

## Docs and skills

1. README, under the tabs and their dots: the title of the tab, and alerts.
2. `app` skill: what may get an alert and what one may say.
3. `accessibility` skill, if it lists what is announced: an alert repeats
   nothing that the page does not also say.

## Done when

With alerts chosen, a fetch that ends while the tab is in the background and
brings a message from Brian shows an alert "Message from Brian", and pressing
it opens "Messages". The title of the tab says "(1)
nntp2" until "Messages" is opened. `npm run check` passes.

## Result

Built as designed. `app/web/arrived.ts` finds what arrived,
`app/web/alertText.ts` has the words and the page, `app/web/useAlerts.ts` has
the choice, the permission and the alert, and `app/web/useTabTitle.ts` the
title. `Alerts` is in `app/web/Preferences.tsx`, and `App.tsx` calls each hook
once. `useWhenFetched`, in `app/web/queries.ts`, says when a fetch is over. What
differs, or was left open:

1. The name is from `personName` in `src/privacy.ts` and not from
   `connectionName`. The two give the same for a connection who has a name, and
   only the first can name someone in a group whom the user does not follow.
2. The end of a fetch is taken from the caches and not from what React draws. A
   browser holds back the timers of a hidden tab, so React could have drawn only
   after the fetch, with the state from before it gone.
3. An alert has `renotify`. With `tag` alone, a browser may change the alert that
   is there without showing it again.
4. An alert for a reply opens the reply, in its thread. With several, it is one
   of them.
5. An invitation to an event that is past or cancelled when it arrives gets no
   alert: there is nothing to come to. One that the page had while it was past,
   and that is moved to a later day, is an edit and gets none either.
6. The section shows once the user is set up, since nothing is fetched before.
7. The page that is open has no dot, so the title does not count what a fetch
   brings to it, also when its tab is in the background. An alert still says it.
   `useSeen` keeps that it was seen only once the user does something in the page
   again. If the page is closed or loaded again before that, and another tab of
   the app is open then, there is a dot. With alerts off, nothing outside the page says
   that something came to it.
8. It was tried in Chrome with no window, with two users whose repositories were on one
   computer. There the sound was measured and not heard. The walkthrough and `npm run check` were not run, and
   there is no scenario for it.
9. The user decided on 2026-12-29 that two open pages of the app need not know of
   each other yet. One in the background alerts while another is in front, and
   about what was read there, and two in the background both alert.
   `app-in-several-tabs` in `docs/plans/todo/` is the plan for it.
10. The user decided that the title leaves out the page that is open, as in 7.
11. The user decided that an alert goes by the rule of the dots: it is for what
   was made after the fetch before the last one that brought something from its
   author. For someone whom the user does not follow it goes by the last fetch before
   this one, of anyone. Something written before that and published after it gets
   none, and neither does anything from someone just added. An item goes
   by when its first version was made, and a message by its last edit.
12. The user decided that one alert counts all since the page was last in front.
   It shows again only when a fetch brought something new.
13. The user asked for a sound, which the design did not have.
   `app/web/alertSound.ts` plays two short notes. Chrome's code for the Mac sets
   no sound on an alert, and on Windows and Linux it leaves the sound to the
   system. The page therefore plays its own, and makes the alert `silent` when it
   did, so that there is one sound everywhere. When the browser allows the page
   none, because nothing was pressed in it since it was loaded, the alert is not
   `silent`, and the browser does what it does.
14. Some browsers have `Notification` and do not let a page make one. The section
   shows there, and no alert does. The fetch goes on as usual.
15. The user decided that "Play a sound", a second choice under "Alerts", turns the
    sound off. It is on at first, is kept in the browser as `alert-sound`, and
    shows while alerts can be chosen. With it off an alert is `silent`, so
    that the browser makes no sound of its own either. The two notes stay.
16. The user decided to leave it that someone in a group whom the user does not follow
    can be missed. With a fetch each minute, what they write at 10:00 and publish
    at 10:05 gets no alert, because it is older than the last fetch, and there is
    no dot for them.
17. The user decided to keep the joined words, as in "2 new messages and 1 reply".
    Rule 5 under "Words and looks" in the `front-end` skill allows them for a count
    of several kinds, and for nothing else.
