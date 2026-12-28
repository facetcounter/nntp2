# A private post for many readers is slow for everyone it is not for

Level: low
Confirmed: yes

## Where

`openParts` in `src/seal.ts`, which tries every slot, and `openContent` in
`src/private.ts`, which remembers the answer in memory only.

## What happens

A slot does not say whose it is, so a reader tries each one. Someone who
follows the author and is not a reader tries all of them, one decapsulation
each, before they know that the post is not for them. With 255 slots, the most
that a post can have, that took 109 ms of processor time, and 255
decapsulations alone took 101 ms. On a busy machine it took from 370 to 1,360
ms by the clock.

The app pays this once for each such post at every start, and the command line
on every run that opens private posts. Nothing that the review read limits how
many of them one author publishes. Each is valid, so none is listed as a
problem. The slots can be rubbish: only the author can tell.

What limits it:

1. Such a post is 298 KB, which the author has to publish and each follower has
   to fetch.
2. The app gets slower and does not fail, and shows nothing false.
3. The follower can disconnect from the author.

Nobody has measured a feed with many such posts, or a machine that is not busy.

## How to see it

1. Seal a post with `seal` to 255 encryption keys, none of them the reader's.
2. Call `open` on it with the reader's own encryption, and measure
   `process.cpuUsage()` before and after. It returns undefined, after about a
   tenth of a second.

The third session of the
[first pass](../../reviews/crypto/2026-12-28-private-posts-first-pass.md) of the
review of private posts found this, and the fourth measured it again. No test
has it.

## What should happen

A post that is not for the user costs them its slots once, and not again at each
start. How is not decided. Question 6 of
[feed-index](../../plans/todo/feed-index.md) asks whether to remember on disk
which private items did not open. That does not limit what many new posts cost
the first time.
