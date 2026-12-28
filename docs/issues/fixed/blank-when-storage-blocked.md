# The app is blank when the browser blocks site storage

Level: medium
Confirmed: yes

## Where

`app/web/useStored.ts`, reached from `useTheme` in `App.tsx`.

## What happens

Reading `localStorage` throws a `SecurityError`, and nothing is drawn. The
script in `index.html` catches this and says that the page then follows the
system.

## How to see it

1. Open the app in Chrome with site data blocked for all sites.

## What should happen

The app works, and does not remember preferences.

## Result

`useStored` in `app/web/useStored.ts` now catches the error when it reads and
when it writes. With storage blocked, nothing is chosen when the page opens,
so it follows the system and asks every question. A choice the user makes then
works in every component until the page closes. The same holds for a single
choice that cannot be written, such as when the storage is full.

The test is in `app/web/useStored.test.ts`. The fault and the fix were also
seen in Chrome with site data blocked.
