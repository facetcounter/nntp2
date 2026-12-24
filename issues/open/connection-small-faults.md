# Small faults in connections and troubleshooting

Level: low
Confirmed: no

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
