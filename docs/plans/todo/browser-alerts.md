# Alerts from the browser

While the app is open in a browser on a desktop computer, it can show an
alert of the computer's own when something arrives that the user would want
to know of, such as a message or a reply to them. Today the user learns of it
only by looking at the page, so a tab that is in the background says nothing.

Little arrives by itself until [fetch-on-a-timer](fetch-on-a-timer.md) is
built: a fetch is what brings something, and the user presses it.

## Open questions

1. What gets an alert: a message, a reply to the user, an invitation, a vote
   that opens, or anything new at all, and whether the user chooses.
2. What an alert says. It is shown outside the page, on a screen others may
   see, so whether it names the person, and whether it ever shows the words
   of something private.
3. When the app asks the browser for permission, and what it says first.
4. Whether an alert is shown while the page is in front, or only when it is
   not.
5. What pressing an alert opens.
6. Whether a mark on the tab or its title is part of this, for someone who
   refuses alerts.
7. Whether anything can alert once every page is closed and the app still
   runs, or whether that waits for [desktop-app](desktop-app.md).
8. Whether a phone's browser is left out, and how the app tells.
