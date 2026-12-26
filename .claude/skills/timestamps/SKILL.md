---
name: timestamps
description: Read this when you write, read, compare, sort, send or show a date or a time anywhere in `src/`, `app/`, `site/` or `scripts/`, or add a header or an API field that holds one.
---

# Timestamps and time zones

A time is in UTC everywhere except on the page. The front end in `app/web/`
is the one place that applies a time zone, because only the browser knows
where its user is. The server may run somewhere else, and a signed file is
read by people in every zone.

## Writing and passing on a time

1. Write a time as an RFC 3339 string in UTC that ends in `Z`, such as
   `2026-12-09T03:57:46Z`. This holds for headers in signed files, fields of
   the API, the output of commands, and logs.
2. Make the time for a header with `now` in `src/signed.ts`. It has whole
   seconds, and milliseconds for a message: two sent in one second would
   otherwise change places. Elsewhere use
   `toISOString()`, which is always UTC.
3. Turn a time from another program into UTC where it enters the code, as
   `log` in `src/git.ts` does. Git writes a commit's date with the offset
   of whoever made it.
4. Never write a time with no zone, such as `2026-12-09T03:57:46`.
   JavaScript reads it as local time, so it means a different moment on each
   computer.
5. Do not use the local parts of a `Date` outside `app/web/`: `getHours`,
   `getDate`, `toLocaleString`, `toLocaleTimeString`, or `new Date(2026, 0, 2)`.
   They give the zone of the server.
6. When a message made in `src/` has to say when, say how long:
   "Try again in 12 minutes." That is true in every zone, as `tryAgain` in
   `src/hosts/github.ts` does. A clock time goes to the page as a field, and the
   page formats it.

## A time that the user types

1. In a command, refuse one with no zone, with `timeOf` in
   `src/verbs/input.ts`: the zone of the computer is not always that of the
   user, and nothing would show the mistake before it is signed. It turns an
   offset into UTC. For one that has to be yet to come, use `laterTime` beside it.
2. In the page, use a `datetime-local` box, which has no zone in its value.
   `utcOf` in `app/web/localTime.ts` makes the UTC string to send, `localOf`
   fills the box from one, and `zoneNote` says under the box whose zone it is.
3. Refuse a time that was typed and cannot be read as it stands. Never treat it
   as none, and never let `Date` move it to another day. `timeOf` does so in a
   command, and `unreadable` in `app/web/localTime.ts` says it beside the box.

## Reading and comparing

1. Accept an offset in a file someone else wrote. "Times" in the
   [format](../../../docs/format.md#times) allows a reader to meet one, and
   `time` in `src/signed.ts` checks it. Never rewrite the value: the
   signature covers it.
2. Compare times as moments, with `Date.parse`, never as strings.
   `2026-12-09T01:00:00+02:00` is before `2026-12-09T00:00:00Z` and sorts
   after it as text, and so does a time with milliseconds beside one without.
3. When two times are equal, order by something that is the same for every
   reader, such as the item key, as `buildFeed` in `src/feed.ts` does.
4. Treat `created` and `updated` as their author's claim. A clock can be
   wrong, and an author can write any time, so never use one to decide whom
   to trust.

## Showing

1. Format a time with `when` in `app/web/common.tsx`, and a day with no time,
   for a claim that is about days such as since when someone has followed
   someone, with `day` beside it. Show who wrote what and when with `Time` from
   `app/web/ui/`, which is short and has the whole moment on hover. Show when
   something happens, with its end, with `during`. All use the
   zone and the language of the browser. Do not write a second formatter for the same
   form, and do not name a zone or a language in the call.
2. Format as late as possible, in the component. State, queries and props
   hold the UTC string, so that nothing has to read a formatted time back.
3. Commands print the UTC string as it is. It ends in `Z`, so it is clear,
   and a script can read it.

## Testing

1. Write times in tests as UTC strings with `Z`.
2. Expect what the browser's formatter gives for the same moment, as
   `app/web/Update.test.tsx` does, and not a written clock time. A test with
   a clock time passes only in its author's zone.
