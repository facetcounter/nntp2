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
