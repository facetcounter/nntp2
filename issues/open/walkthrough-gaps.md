# The walkthrough and its script differ

Level: low
Confirmed: no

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
