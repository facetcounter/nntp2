# Small faults in publishing and versions

Level: low
Confirmed: no

## Where

`src/own/`, `src/profile.ts`, `src/cli.ts`.

## What happens

1. When another computer published first, the message says to publish again,
   which fails every time (`src/own/publish.ts`).
2. After version 2 is removed, the next edit is version 2 again
   (`src/own/items.ts`). If the first was published, replies to it now point
   at other text, and `docs/format.md` says that a version always has the same
   bytes.
3. No test fails when an item may pass as a profile (`src/profile.ts`).
   Another check covers it today.
4. `repository publish` on the command line prints the warnings of a publish
   only while the user moves (`sayPublished` in `src/cli.ts`). After an upload
   to a static host nobody hears that people do not get the new index, or that
   a web server kept a file that no tree has. `--json` has them.
5. No test fails without these, in `src/own/`: the author in the comparison of
   reactions (`items.ts`), the line break before the rule for the key in a
   `.gitignore` that does not end with one (`keyfile.ts`), the refusal to
   publish with no profile, and the advice to sign in after a failed push
   (`publish.ts`).
