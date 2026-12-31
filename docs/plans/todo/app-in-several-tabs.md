# The app open in several tabs

When the app is open in more than one tab or window of a browser, each page
alerts and counts by itself, as if the others were not there. Someone who keeps
two open should get one alert for one message, with one sound, and none about
what they have just read in the other.

What goes wrong today, in `app/web/useAlerts.ts`:

1. A page in the background alerts while another page of the app is in front.
2. It alerts about what the user read in the other page, because it goes by what
   it had itself before its fetch.
3. Two pages in the background both alert for the same message, and each plays
   the sound. The second takes the place of the first and shows again.
4. Each page counts from when it was last in front itself, so the counts of two
   pages can differ.
5. The title of a page in the background keeps its count until that page reads
   again, though the user opened the tabs in the other.

## Open questions

1. How the pages know of each other: a message from one to all, a lock that one
   of them holds, or something kept in the browser.
2. Which page alerts, and what happens when that one closes.
3. Whether pressing an alert goes to the page that is most at hand, and not to
   the one that alerted.
4. Whether this also holds between two browsers, or two computers, which share
   only the private memory. [same-user-concurrency](same-user-concurrency.md) is about one user
   in several places in general.
