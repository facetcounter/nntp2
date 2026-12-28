# A ghost's missing post in a thread you wrote in

A thread whose top is a ghost's missing post stays in the feed when something
in it is yours, and shows a plain placeholder at the top. It could say whose
post it is as a stand-in does, and offer to read it.

## Result

Built from the stub. "At the top of a thread" under "Ghosts" in the
[README](../../../README.md#ghosts) says what the user sees.

1. `buildThreads` in `src/feed.ts` makes a stand-in of the missing top, with
   `top` in its `StandInView`. It says "Something by someone you do not
   follow", because nobody can say whether a post is missing or a reply.
2. "Look for it" and `ghost find` take it as any stand-in, with `lookFor` in
   `src/ghosts.ts`. `withReplies` in `src/verbs/feed.ts` keeps what it found
   only while something in the thread is yours.
3. "Hide ghosts" is also under a ghost's post and under a placeholder, in
   `app/web/CheckGhosts.tsx`. `hideGhosts` in `src/verbs/ghost.ts` now forgets
   each lookup that found something in the thread, because a chain can lead to
   another top than the one it started at. This holds for a stand-in in a
   thread too.
4. The words are in `app/web/StandIn.tsx` and `src/cli.ts`.
5. The tests are in `test/threads.test.ts`, `test/feed.test.ts` and
   `app/web/Ghost.test.tsx`.

What the stub did not say:

1. When only private items answer what is missing, the placeholder stays plain
   and has no button, because what is missing may be private too.
2. A lookup, also one in a thread, stops at a ghost's photo, offer or event and
   says so. None of those is in the threads, and what answers it would have
   left the feed with it.
