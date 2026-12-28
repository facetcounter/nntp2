# Small faults in publishing and versions

Level: low
Confirmed: yes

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

## Result

Each fault had a test that failed before its fix. For each guard that no test
covered, the guard was taken out and its new test failed.

1. When the host has commits that are not here, the message of the failed push
   says to bring this computer up to date with git first, as the next publish
   says already (`src/own/publish.ts`, `src/own/host.ts`, `src/own/place.ts`).
2. `nextVersion` in `src/own/items.ts` numbers every new version: an edit, a
   changed offer, a cancelled event and a changed answer. It goes past each
   version in git's history that was published or may have been. One that was
   never published gives its number back. `docs/format.md` says so.
3. `test/profile.test.ts` has an item with every header that a profile needs.
4. `sayPublished` in `src/cli.ts` prints every warning, after
   `repository publish` and after each command that publishes.
5. `test/items.test.ts`, `test/keyfile.test.ts` and `test/publish.test.ts` have
   the four guards.
