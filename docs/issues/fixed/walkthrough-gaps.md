# The walkthrough and its script differ

Level: low
Confirmed: yes

## Where

`docs/walkthrough.md`, `scripts/walkthrough.ts`.

## What happens

1. Scenario 17, step 3: the script cancels and starts again, and never empties
   "Display name" in the same dialog.
2. The script does not check some of what the document says people see, in
   scenarios 2, 5, 10, 11, 12, 13, 18, 19, 23 and 24.
3. The table of scenarios says that only facetcounter-test sees the change in
   scenario 8. Phil does too.
4. Scenario 42, step 2: the script does not drag the picture.
5. The table of commands has none for "Copy my connection info", although the
   text says that everything can be done without the app.

## Result

1. In scenario 17, `scripts/walkthrough.ts` empties "Display name" in the same
   form, checks that the line is the pasted one again, and adds from there.
2. The script checks more of what `docs/walkthrough.md` says people see, in
   scenarios 2, 5, 10, 11, 12, 13, 18, 19, 23 and 24. It does not check two
   things that no page of the three shows: what anyone can see on GitHub, in
   scenario 24, and that "Remove" on the page of connections does the same, in
   scenario 10, which `app/web/ConnectionsPage.test.tsx` covers.
3. The table of scenarios says that Phil sees the change in scenario 8 too.
4. In scenario 42 the script drags the picture, down and not sideways, because
   the picture is higher than it is wide.
5. The table of commands has "Copy my connection info", with `identity show`,
   which prints the public key and the address.
