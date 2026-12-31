# Error messages that say more, and offer the fix

Every error the app can show is gone through. Wherever the app can know more
about what went wrong, the message says it, and wherever the app can put it
right, the message has a button that does. Today many messages pass on the
words of the browser, of git or of a host, such as "Failed to fetch", and
leave the user to work out what happened and what to do.

It starts from [failed-to-fetch](../../issues/open/failed-to-fetch.md), which
is the first case and can be fixed alone.

## Open questions

1. How the errors are found: every `throw` under `src/` and `app/`, every
   `failed:` in `app/web/queries.ts`, and what git, a host and the browser
   say that is passed on as it is.
2. Where the better words are written, so that a command and the page say
   the same: the verbs skill has an error for what the user did wrong say
   what to do, and this would hold every other error to that too.
3. Which fixes the app may offer as a button, and which it only describes. A
   fix that publishes, removes or replaces something still asks first.
4. What an error that nobody foresaw shows: the words that came, and where
   to report them.
5. Whether several failures with one cause, such as a server that is gone,
   show as one message.
6. Whether it is one pull request, or one for each part of the app.
