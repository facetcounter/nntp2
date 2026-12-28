# Preferences page

## Goal

The app has one page for how it behaves: choices that are the user's own,
are not content, and are never published. It starts with whether "Publish"
asks first. Other plans add to it, so that each does not find a place of its
own.

## Design

1. The page is at `#/preferences`, with "Preferences" at the end of the
   header as its link. Both are there at every setup step, because some of
   what the page will hold, such as how the app looks, matters before the
   steps are done.
2. "Ask before publishing" moves here from the profile page, under the
   heading "Publishing". The profile is who the user is and is public. This
   choice is neither.
3. A section that needs an identity shows only when the stage is `ready`.
   "Ask before publishing" is kept for one identity on one branch, so it is
   one of these. Until another plan adds a section, the page says before then
   that there is nothing to choose yet.
4. A choice takes effect at once. There is no "Save".
5. A choice is in `localStorage`, as rule 3 under "Where code goes" in the
   [app skill](../../../.claude/skills/app/SKILL.md) says. The page says that
   its choices are for this browser only.

## Steps

1. `app/web/usePage.ts`: `preferences` in `Page` and `PAGES`.
2. `app/web/Preferences.tsx`: the page, with "Back to the feed" at the top
   as the profile page has.
3. `app/web/App.tsx`: the link, and the page beside the feed and the
   profile. Before `ready`, every page but this one still goes to the
   profile page, and this one shows in place of the setup steps, with a link
   back to them.
4. `app/web/Profile.tsx` loses the checkbox. In `app/web/Publish.tsx`, "You
   can turn this back on in your profile" names the new page.

## Tests

Beside the code in `app/web/`, as "Tests and tools" in the
[front-end skill](../../../.claude/skills/front-end/SKILL.md) says. The test of
the checkbox moves from `Profile.test.tsx` to `Preferences.test.tsx`.

1. Turn the question off in the publish dialog. The page shows it off, and
   turning it on there makes "Publish" ask again.
2. A post being written is still there after a look at the page.
3. With no key file, the page opens, reload keeps it open, and the link back
   leads to the setup step.

## Docs and skills

1. README, "The local app": the link at the top, the page, and where "Ask
   before publishing" is.
2. App skill, "The front end", rule 1: the one page a user can open before
   the setup steps are done. A new rule says what belongs on the page.

## Done when

"Ask before publishing" is on the Preferences page and nowhere else, the page
opens at every setup step, and `npm run check` passes.

## Result

Built as planned, on one branch with [accessibility](accessibility.md) and
[themes](themes.md). `app/web/Preferences.tsx` is new. The "Look" section of
themes shows at every step, so the page never says that there is nothing to
choose.
