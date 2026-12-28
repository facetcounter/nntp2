# Every emoji to react with

## Goal

The emoji to react with are under each item, where they can be seen, and "…"
beside them opens a picker with every emoji there is, which can be searched.
Before this, a "+" opened a box with six, and nothing said what it was for.

## Design

"The local app" in the [README](../../../README.md) says what is under an item.
The format already allows any emoji as a reaction, so nothing in it changes.

1. The six that were in the box, 👍 ❤️ 😂 🎉 😮 😢, are buttons in the row
   with the reactions, after them. One that is already a reaction on the item
   is left out, as before.
2. "…" follows them, called "More emoji". It opens a popover that holds the
   picker. Choosing an emoji adds the reaction and closes it.
3. The picker is
   [emoji-picker-element](https://github.com/nolanlawson/emoji-picker-element),
   a custom element with search, groups and skin tones, which works with a
   keyboard and a screen reader and leaves out what the system cannot draw.
   Its list is `emoji-picker-element-data`, made from the Unicode
   Consortium's data. Both are under Apache-2.0.
4. The picker would fetch its list from a public server. It is given the file
   among the packages instead, which Vite serves from this computer.
5. The picker is drawn only while its popover is open. There is a row under
   every item, and each picker reads the whole list.
6. Its colours are those of the theme, through the custom properties it has.

## Steps

1. Add the two packages.
2. `app/web/AllEmoji.tsx`: the element, its list and its event.
3. `app/web/Respond.tsx`, `useRespond.ts`: the row, "…" and the popover.
4. `app/web/style.css`: the colours, and where the popover goes.
5. `scripts/walkthrough.ts`: a reaction is one press.

## Tests

1. The six are in the row, and one that is there already is not offered.
2. A reaction from the row gives the focus to "…", unless the user has gone
   elsewhere.
3. The picker is not in the page until "…" is pressed. What is chosen in it
   becomes a reaction, the popover closes, and "…" has the focus.
4. One chosen while another change runs is dropped.
5. The list's address is on this computer.

## Docs and skills

1. README, "The local app". `docs/walkthrough.md`, scenarios 3 and 18.
   `docs/accessibility.md`, step 5.
2. The app skill: the page asks nothing of another server.

## Done when

1. Under a post, 👍 adds a reaction with one press, and "…" opens every emoji.
2. `npm run check` passes.

## Result

Built as planned.

1. `app/web/AllEmoji.tsx` is new, with its test. `Respond.tsx`,
   `useRespond.ts`, `style.css`, and the tests of the feed, of responding and
   of accessibility changed.
2. `package-lock.json` got only the two packages. `npm install` also moved
   TypeScript to a newer version, and that was taken out again.
3. The popover of the picker may open over its button when there is no room
   under it. The picker is taller than the box of six was.
4. A browser with no anchor positioning shows it in the middle of the window,
   as it did the box.
5. The tests stand in for the picker, because the stand-in page has no
   IndexedDB. It was opened in Chrome with no window: it drew its emoji, took
   the theme's colours, and asked only `localhost`. Nobody has gone through
   it with a screen reader.
6. The words of the picker, such as "Search", are its own and in English:
   [localization](../todo/localization.md).
