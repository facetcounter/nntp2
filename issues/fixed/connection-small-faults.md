# Small faults in connections and troubleshooting

Level: low
Confirmed: yes

## Where

`src/connections.ts`, `src/troubleshoot.ts`, `src/git.ts`.

## What happens

1. For a profile in a newer format, `connection troubleshoot` says that only
   its owner can fix it, when the user has to update nntp2.
2. `connection troubleshoot` makes the connections directory, although it says
   that it changes nothing (`checkCopy`).
3. With ten directories with key-like names before the real one, `connection
   find` says that there is no profile yet, and `connection create` accepts
   the same address.
4. No test fails without the `--` before an address in `clone` and `peek`, or
   the limit `PEEK_FILES`.
5. `connection create` refuses an empty address, or one with a space in it,
   with "a location is a git URL with no spaces". A location can also be a
   `files+https://` address, so the message is wrong for someone who pasted
   one of those with a space (`checkAddress`).

## Result

Changed in `src/connections.ts`, `src/troubleshoot.ts` and `src/git.ts`, with
tests in `test/connections.test.ts`, `test/reading.test.ts` and
`test/staticcopy.test.ts`.

1. `connection troubleshoot` says to update nntp2, also for a static host.
2. It makes no directory. It tests whether you may write in the connections
   directory, or in the nearest directory above it when there is none.
3. `peek` counts only files that are there towards `PEEK_FILES`, so names that
   lead to no profile cannot hide the real one. When ten or more `profile.txt`
   files that do not verify come before the real one, `connection find` still
   does not reach it, because each file read can be a request.
4. A test fails without each `--`, and one fails without the limit.
5. The message names both kinds of address. An empty address has a message of
   its own.
