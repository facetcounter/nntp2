# A profile that is a link to a device hangs the app

Level: medium
Confirmed: yes

## Where

`profilesIn` in `src/connections.ts`.

## What happens

`profilesIn` follows a symbolic link, and `readTree` does not. A connection
can make `profile.txt` a link to a device. Reading `/dev/zero` fills the
memory. Reading `/dev/stdin` never ends, and after a few more reads the whole
app stops answering. The link stays in the copy on disk.

## How to see it

1. In a connection's repository, commit `<64 hex>/profile.txt` as a link to
   `/dev/zero`.
2. Run `nntp2 connection pull`, then `nntp2 connection list`, with a limit on
   time and memory.

## What should happen

A link gives a warning on that one connection. `!v.isFile()` in `src/tree.ts`,
which keeps the same thing out of the feed, gets a test.

## Result

`profilesIn` in `src/connections.ts` reads a profile only when it is a file,
so a link is a profile that is missing, with a warning on that connection.
The tests are in `test/connections.test.ts`, and in `test/tree.test.ts` for
`readTree`.
