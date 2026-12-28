# A long chain of replies stops the whole feed

Level: medium
Confirmed: yes

## Where

`thread` in `buildFeed` in `src/feed.ts`; `app/web/Thread.tsx`.

## What happens

The thread is built by a function that calls itself once for each reply in a
chain. At about 2,000 replies it runs out of stack, and the feed shows
nobody's posts. The page draws threads the same way.

## How to see it

1. Make one connection publish a chain of 2,000 signed replies, each to the
   one before.
2. `nntp2 feed show` fails with `Maximum call stack size exceeded`. With 1,500
   it worked.

## What should happen

One person's thread cannot stop the rest of the feed.

## Result

`buildFeed` in `src/feed.ts` no longer calls itself. It puts no reply deeper
than 50 levels: a deeper one comes after what it answers, so the page, the
command and JSON can all follow the thread. `feed show` also no longer fails on
a text with very many lines. The test, in `test/feed.test.ts`, has a chain of
20,000.
