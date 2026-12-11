---
name: commands
description: Read this when you change `src/cli.ts`, `src/store.ts` or `src/git.ts`, or add a command to the `nntp2` tool.
---

# Commands

## Where code goes

1. `src/cli.ts` parses arguments, reads `config`, calls `src/store.ts`, and
   prints. Keep the work out of it, so the same steps can be tested and
   reused without a process.
2. `src/store.ts` reads and writes the user's own content repository. It
   takes every path as an argument and never imports `src/config.ts`. Tests
   then point it anywhere, and simulated users need nothing more than
   different paths.
3. `src/git.ts` is the only file that runs git. Pass it paths relative to
   the repository. Git resolves symlinks, and on macOS the temp directory is
   one, so absolute paths can look like they are outside the repository.
4. Only `src/cli.ts`, `src/store.ts` and `src/git.ts` use Node modules. The
   format code must still run in a browser. See the [structure skill](../structure/SKILL.md).

## Acting as a user

1. A command acts as whoever owns the content repository at `config.meDir`
   and the key file at `config.keyFile`. Do not add a "user" option. To act
   as someone else, set `NNTP2_ME_DIR`, as described under "Simulating
   several users" in the [README](../../../README.md).
2. A command writes only under `config.meDir`. It never writes in
   `config.friendsDir`. See "The owner controls it" in
   the [content skill](../content/SKILL.md).

## Writing the profile

1. Start from the profile on disk and change only what the user asked to
   change. Pass `others` back to `writeProfile`, so headers written by a
   newer tool survive. See "Changing the format" in the [structure skill](../structure/SKILL.md).
2. Set a new `updated` time on every write. Readers keep the newest profile
   they have seen, so an old time would hide the change.

## Messages and exit codes

1. Exit with `2` for a usage error and `1` for a failed command. Print the
   error to stderr as `nntp2 <command>: <message>`.
2. Say in the message what to do next, such as which command to run first.
3. A command that writes into the content repository and does not publish
   says that nothing is published until it is committed and pushed.
4. Never print the secret. `keygen` prints the userid and the key file's
   path, and nothing else about the key.

## Tests

1. Test commands in `test/cli.test.ts` by running `src/cli.ts` in a new
   process against a fresh git repository in a temp directory, with
   `NNTP2_ME_DIR` set. Never point a test at the real `me/`.
