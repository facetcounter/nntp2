# Connections page

## Goal

A page in the app where you set up the people you read, and test that you can
read each of them. It says what is wrong and what to do, for all of them at
once, without waiting for a fetch to fail first.

## Design

This plan builds on read-anonymously. Reading has one way, so the page has
one thing to test for each connection, and nothing to choose.

The page is about other people only. Where you publish, and testing it, is on
your profile page, in the where-you-publish plan.

### The page

1. A new page, `#/connections`, is linked from the top of the app as
   "Connections", next to "Preferences". `usePage` gets `connections`.
2. **Your connections** is a table with these columns:
   1. Name.
   2. Address.
   3. When it was last fetched.
   4. A result, empty until tested.

   Each row has the following:
   1. "Test", which runs `connection troubleshoot` and opens its checks
      under the row.
   2. "Remove".

   "Test all" tests them in turn, one at a time, so that a long list does
   not open many connections to one host at once. A row shows "Testing…"
   while it runs.
3. **Add a connection** is the form that is in the "Add connection" dialog
   now, on the page itself.
4. The left column of the main page keeps its list of connections. Its
   "Add" button becomes a link to the page's form. "Troubleshoot" beside a
   connection becomes a link to the page, which tests that connection when
   it opens. The troubleshooting dialog goes: the page takes its place.

## Steps

1. The page, with its two sections, and the link at the top.
2. The left column's links, and taking out the troubleshooting dialog.
3. The documents.

## Tests

1. **"Test all"** tests the connections one at a time, and shows each
   result in its row.
2. **Removing a connection** from the page asks first, as it does now.
3. **The page** passes the accessibility tests, with a heading for each
   section and the results announced.

## Docs and skills

1. **README:** "The local app". "Following someone" points to the page.
2. **Other documents:** `docs/walkthrough.md`, which opens the page and
   tests Brian's connection to Phil.
3. **Skills:** app, connections and front-end.

## Done when

1. As Brian, opening "Connections" and pressing "Test all" shows every check
   passing.
2. After one connection's address is changed to one that is not there, "Test
   all" shows what is wrong in that row, and the others pass.
3. `npm run check` passes.

## Result

Built as planned. The page is `app/web/ConnectionsPage.tsx`, with
`useTests.ts`, which runs the tests and says what shows, and
`useConnectionDialog.ts`. The left column, the form and the dialogs are in
`app/web/Connections.tsx`. The addresses are in `app/web/usePage.ts`, and
`useVisited.ts` keeps the page once it was open. Tests are beside each.

What differs from the plan, or was left open by it:

1. **"Troubleshoot" stays in the form.** It is also under an address that could
   not be added and under someone "Find" could not read. Those are no
   connections, so they have no row. It opens the same checks in the form. The
   dialog is gone.
2. **"⋯" is in both places.** The plan did not say where the whole public key,
   the bio and the rest of the details go. They stay in the left column, and
   each row of the table has them too.
3. **The word is "Remove" everywhere.** The app said "Disconnect" for what the
   plan and the command call "remove".
4. **"Clear" is in the place of "Cancel"** in the form, which is no dialog any
   more. After someone is added, their key to check is still in a dialog, and
   then the form is empty.
5. **The address asks once.** `#/connections/add` and
   `#/connections/<public key>` become `#/connections` when the page has done
   what they ask, so a reload does not test again.
6. **The page is hidden and not taken out** when another opens. What was typed
   in the form stays, and "Test all" goes on.
7. **"Test all" opens only the checks of what is wrong.** "Checks" in a row
   opens the others. A result of an address that the connection no longer has
   does not show.
8. **The ghost beside a name** is in the table too, as ghosts asks of every
   place that lists connections. The strays are in the left column only.

Both cases of "Done when" were tried in Chrome as a throwaway Brian, against
local repositories. The walkthrough has a new scenario 30. Its script was
changed to match and was not run, because it publishes to GitHub.
