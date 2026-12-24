# The app is blank when the browser blocks site storage

Level: medium
Confirmed: no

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
