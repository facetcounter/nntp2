# Small faults in the tests

Level: low
Confirmed: yes

## Where

`test/`, and the tests in `app/web/`.

## What happens

1. "with nothing in an older format, the profile page offers no upgrade"
   (`app/web/Upgrade.test.tsx`) cannot fail. It looks before the answer is
   drawn.
2. `test/bytes.test.ts` uses `facetcounter` as a user, and
   `test/connections.test.ts` uses `sam`. Rule 7 of `CLAUDE.md` forbids both.
3. No test fails without these, in `src/connections.ts`: the limit
   `MOST_FOUND`, the refusal of spaces in a location, names compared without
   regard to case, and the warnings that a copy fetches from another address
   and that a repository has other profiles.
4. No test fails without these, in `app/web/`: changes while the browser is
   offline (`client.ts`), "Check that this is the public key they gave you."
   and `gitAddress` (`Connections.tsx`), `canSave` and "Edit" hidden on what is
   not text (`Own.tsx`), what is shown for an image or a post that cannot be
   drawn (`Markdown.ts`), and the white ground of a smaller image
   (`chosenImage.ts`).

## Result

Each behaviour was taken out by itself, and a test failed each time. No code
under test changed.

1. The test in `app/web/Upgrade.test.tsx` waits until the page has drawn what is
   not published, and fails when an upgrade is always offered.
2. Both files use `facetcounter-test`.
3. In `test/connections.test.ts`, `test/moves.test.ts` and
   `test/reading.test.ts`: at most twelve repositories of an account are read,
   and a repository with another profile is a warning. Names are compared
   without regard to case when a connection is added, removed or followed to
   another address. Tests had the rest already: a location with a space, the
   deletion of strays and the search for a connection by name, both without
   regard to case, and a copy that is from another address.
4. In `app/web/`: `client.test.ts` is new. `Connections.test.tsx`,
   `Markdown.test.ts` and `chosenImage.test.ts` have the others. `canSave` and
   the hidden "Edit" had tests already. `gitAddress` is now called by
   `readingAddress`, in `useAddConnection.ts`.
