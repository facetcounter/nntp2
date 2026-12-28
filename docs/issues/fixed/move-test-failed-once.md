# A test of moving to a repository failed once on Linux

Level: low
Confirmed: yes

## Where

`test/moveplaces.test.ts:172`, in "from a folder to a repository: Brian is told,
follows, and misses nothing until the move ends".

## What happens

The test failed once on Linux, in run 52172751992 of the Check workflow, on
commit 75d203a of `main`, on 2026-12-27. The newest post in Brian's feed was "to
both" where "only new" was expected.

The same job passed when it was run again with nothing changed. The test also
passed on Linux in the two runs before, 52159226527 and 52165053749.

The cause is not known.

## How to see it

Read the first attempt of the job for Linux in that run. Nobody has made it fail
again.

## What should happen

The test passes every time.

## Result

The cause was the test, and nothing in moving. A post has its time to the
second, and `buildFeed` orders two of one second by their keys, which are
random. "to both" and "only new" are written a second or so apart, so on a fast
computer they sometimes shared a second, and then "to both" came first half the
time. Nobody made the test fail again to prove this.

The test in `test/moveplaces.test.ts` now checks that Brian's feed has both
posts, in any order.
