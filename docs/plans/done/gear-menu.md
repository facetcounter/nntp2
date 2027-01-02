# A menu under the gear

## Goal

The gear at the top of the page opens a menu with "Profile", "Hosting and connecting"
and "Settings". Where the user publishes has a page of its own. The user's name at the
top no longer opens the profile: it opens "Copy connection string", and nothing else.

## Design

The user decided these on 2027-01-01.

1. **The gear** is a button that opens a menu, with `popover`, as the
   [web-platform skill](../../../.claude/skills/web-platform/SKILL.md) has it. The menu
   has three links. Pressing one closes it. The gear has a line under it while one of
   the three pages is open, and the link of that page is marked in the menu. Before the
   user is set up the gear is what it was, a link to "Settings": nothing else opens
   then.
2. **The name** stays in the header, with the start and the end of the public key. It
   is a button that opens one thing: "Copy connection string", with what "Copy my
   connection info" said when it had copied or could not. When nobody can be told
   where to read the user, it says so and links to the profile page, which says why.
3. **"Hosting and connecting"** is a new page, `#/hosting`. It has "Where you publish",
   whole, which leaves the profile page, and under it a link to the page of
   connections, which stays as it is. `TEST_PLACE` is `#/hosting/test`.
4. **The profile page** keeps the handle, the bio, the key, the content repository and
   the copy, and what it says when the format or the encryption key needs the user.
   The setup steps stay there.
5. **Words.** "Copy my connection info" is "Copy connection string" in both places.
   "Share your place" was easy to take for something else: the button is "Set up
   content hosting for guests" and the heading "Content hosting for guests". The
   section of the README is "Hosting content for guests".

## Steps

1. `usePage.ts`: the page `hosting`, and `TEST_PLACE` under it.
2. `YourMenu.tsx`: the name with its copy, and the gear with its menu.
3. `Hosting.tsx`, and `Profile.tsx` without `Place`.
4. The words.
5. The style sheet.

## Tests

1. The menu has the three links, marks the open page, and closes when one is pressed.
2. Before setup the gear is a link to "Settings".
3. The name copies the line, says so, and says what to do with no public address.
4. `#/hosting` and `#/hosting/test` are the page of hosting, and the test takes itself
   out of the address.
5. The profile page has no "Where you publish", and the page of hosting has it and the
   link to the connections.
6. axe passes on the header with each menu open, and on the page of hosting.

## Docs and skills

1. README, "The local app".
2. The [ui skill](../../../.claude/skills/ui/SKILL.md), "The top of the page", and the
   [app skill](../../../.claude/skills/app/SKILL.md) where it names the profile page.
3. `docs/walkthrough.md` and `scripts/walkthrough.ts`.

## Done when

The gear opens the three pages, the name copies the line, and `npm run check` passes.

## Result

Built as planned, with one thing more that the user asked for while it was built.

1. `app/web/YourMenu.tsx` is the end of the header: the name with "Copy connection
   string", and the gear with its menu. `app/web/Hosting.tsx` is the new page.
   `Profile.tsx` no longer shows `Place`, and gives `connectionLineOf` and `CopyLine`
   to both places that copy the line.
2. `usePage.ts` has the page `hosting`, `TEST_PLACE` under it, and `ASIDE`: the
   profile, the hosting, the connections and the settings.
3. **One bar that closes each of the four.** The user asked on 2027-01-01 that these
   pages share the bar that the settings had in the place of the tabs. `ClosePage` in
   `Tabs.tsx` is `CloseSettings` for all four, with words for each, such as "Close
   profile". It goes back to the last page that was none of them. The page of
   connections therefore has no tab any more while it is open.
4. The menu under the gear is a `div` and not a `nav`: it is there only while it is
   open, and the page has one `nav`, the tabs or the link that closes.
5. The words changed as the plan says, in `SharePlace.tsx`, the README and the
   message of `src/guests/aws.ts` that names the README's section.
6. `scripts/walkthrough.ts` opens the pages through the gear, copies the line from
   under the name, and presses the link that closes a page before a tab.
   `docs/walkthrough.md` says the same.
7. The tests are in `App.test.tsx`, `usePage.test.ts` and `accessibility.test.tsx`,
   and those of the pages that moved were brought in line.
