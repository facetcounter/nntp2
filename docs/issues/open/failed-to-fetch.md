# "Failed to fetch" when the server cannot be reached

Level: medium
Confirmed: no
Plan: error-messages

## Where

`call` in `app/web/api.ts`, which lets the browser's own error through, and
`Operations`, which shows it.

## What happens

When no server answers at the page's address, every change and every fetch
ends with the browser's words: "Could not save your photo. Failed to fetch",
"Could not fetch. Failed to fetch". Nothing says that nntp2 is not running,
at which address the page looked, or what to do. "Fetch" is also one of the
app's own verbs, so "Failed to fetch" reads as if a connection could not be
reached.

A user of 1.0.2 sent a picture of this on 2026-12-29, after trying twice to
post a photo. Why their server did not answer is not known.

## How to see it

Start the app, open a page, stop the server, and press "Fetch" or post
something.

## What should happen

One message, in the app's words, that nntp2 is not running at this address
and how to start it again, and not one for each thing that was tried. What
the user typed or chose stays, so that they can send it once the server is
back. Whether it does stay today is not checked.
