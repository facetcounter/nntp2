# Cloning your repository fails after 60 seconds

Level: medium
Confirmed: yes

## Where

`gitAsync` in `src/git.ts`.

## What happens

The limit is on the whole time, and not on the time with no progress. A large
repository or a slow connection fails every time, with a message that does not
mention time. A push uses the same function.

## How to see it

1. Serve a good repository over SSH with a stand-in that sleeps for 63 seconds
   first.
2. Run `nntp2 repository init`. It fails, and `me/` is removed.

## What should happen

A clone or a push that is making progress goes on, and one that is stopped
says why.

## Result

In `src/git.ts`, a clone or a fetch now stops after two minutes in which
nothing came, or after 30 minutes in all, and says which. The second limit is
there because a stranger's host could otherwise hold up every fetch by sending
a little at a time. A push has 30 minutes in all. Over HTTPS git prints nothing
while it sends, so curl, or SSH, notices when the host has gone. The tests
are in `test/gitfaults.test.ts`.
