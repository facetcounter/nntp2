# Where you publish

## Goal

Your profile page says where your posts are kept, the address people read
them at and how this computer publishes there, and a button tests that both
work. Setting up asks one question, where your posts should be kept, and a new
kind of place is one more answer to it.

## Design

You read from anyone and choose nothing. You publish to one place, and set it
up once. The README says so under "Reading and publishing". This plan shows
that place. There is no mode, and nothing at the top of the page.

### What every destination says

A **destination** is the place a user publishes to. Whatever kind it is, it is
described by the same four things:

1. Its name, such as "GitHub".
2. The address people read it at.
3. How this computer publishes to it.
4. What signs in there.

| Destination | Read at | Publishes with | Signs in with | Plan |
|---|---|---|---|---|
| GitHub | `https://…git` | `git push` | the token in `.env`, an SSH key, or the sign-in git has | this one |
| Any other git host | `https://…git` | `git push` | an SSH key, or the sign-in git has | this one |
| Codeberg, Forgejo | `https://…git` | `git push` | a token in `.env`, or an SSH key | git-hosts |
| A bucket | `files+https://…/` | upload | a key in `.env` | static-hosting |
| A folder on a web server | `files+https://…/` | copying files | nothing | static-hosting |

`Status` gets `destination`, worked out from the two addresses that
read-anonymously keeps, and from whether a token is set. It uses no network
and runs no other program, so it cannot tell `gh` from any other sign-in that
git has, and says "the sign-in that git has on this computer". It never has a
user name, a password or a token in it.

Do not write an interface for destinations in this plan. There is one way to
publish today. The plan that adds the second knows what the two share.

### The card

1. A card on the profile page, "Where you publish", is under the one with
   your name. It has the name of the destination, "People read you at",
   "You publish with", and a "Test" button.
2. "Copy my connection info" stays where it is. It gives the same address as
   "People read you at".
3. "Test" runs `repository test` and lists its checks in the card, as
   "Troubleshoot" lists its own. The list becomes a component that both use.
   Nothing is tested until the user asks.
4. It is not under "Preferences": that page is for this browser only, and
   this is about your content. It is not with your connections either: those
   are other people.

### Publishing

1. The button is "Publish" for every destination, and never names one.
2. The dialog that asks first says where: "This goes to
   github.com/philLapsley/philLapsley-nntp2, where anyone can read it."
3. A publish that fails has a link, "Test where you publish", beside its
   message in the activity box. It opens the profile page and runs the test.

### Setting up

1. The first step asks for the handle, then "Where should your posts be
   kept?", with a radio button for each answer:
   1. "GitHub", chosen to start with. It shows what it shows now, and "Make my
      repository".
   2. "A git repository you made yourself". It shows the boxes that are now
      under "Use a repository you made yourself", and the commands for cloning
      it by hand.
2. Only what works is listed. Nothing says "coming soon".
3. Choosing an answer keeps the handle that was typed.

### `repository test`

A new verb, thing `repository`, action `test`. `changes` is false and
`network` is true. It gives checks in the shape that
`connection troubleshoot` gives, from `src/troubleshoot.ts`, and leaves
nothing on the host:

1. **Anyone can read it.** The public address is read without a sign-in, as
   read-anonymously reads a connection. If that fails, the repository is
   private or the address is wrong, and nobody can read what you publish.
2. **You can publish to it.** `git push --dry-run` of `HEAD` to a branch
   called `nntp2-test`, with the sign-in that `repository publish` uses.
   1. It signs in and asks to write, and sends nothing.
   2. The branch is one that is not there, so that being behind the host does
      not look like being refused. The third check is for that.
   3. With nothing committed yet there is no `HEAD`, and git refuses before it
      asks the host. An empty commit made with `git commit-tree`, which is on
      no branch, is pushed in its place. Someone who is setting up needs this
      test most.
   4. It does not run the host's hooks or its rules for a branch, so it shows
      that the sign-in works and may write, and no more. Its text says that.
   5. When it fails, the advice fits how this computer signs in: the token,
      the SSH key, or the sign-in that git has.
3. **Nothing there is newer.** The commit on the branch you publish to is one
   this computer has. If not, you published from another computer, and a
   publish from this one would be refused. Commits that are not pushed, and
   changes that are not published, are a note here and not a problem.

`nntp2 repository test` prints the checks as `connection troubleshoot` does.

### Left out

1. Publishing to more than one place at once.
2. Changing where you publish: [move-host](../done/move-host.md). The card
   says where it is and has nothing to edit.
3. When to publish: [publish-modes](../done/publish-modes.md).

## Steps

1. Built: `destination` in `Status`, with the function that works it out.
2. Built: `repository test`, in `src/troubleshoot.ts` and `src/verbs/repository.ts`,
   with its command and its route.
3. Built: the component for a list of checks, and the card. #152 (static-hosting,
   step 7) built the component, "You publish with" and "Test". The name of the
   destination was left.
4. Built: the address in the publish dialog, and the link on a publish that failed.
5. Built: the question in the first setup step. #152 had added the form for a
   bucket or a web server, outside any question.
6. Built: the documents.

## Tests

1. **`destination`:**
   1. GitHub over HTTPS, over SSH, and with a token.
   2. Another host with one address, and with two.
   3. An address with a password in it: the password is in no result.
2. **`repository test`,** against local bare repositories:
   1. When everything works, all three checks pass, and the host has no new
      branch.
   2. With nothing committed yet, they pass too, and `me/` still has no commit.
   3. With an address to push to that does not exist, the second check fails
      and the first passes.
   4. With a public address that does not exist, it is the other way round.
   5. With a commit on the host that this computer does not have, only the
      third check fails.
   6. With a commit that is not pushed, there is a note.
3. **The card** shows the same lines for GitHub and for another host, and
   tests nothing until "Test" is pressed.
4. **The dialog** names the address. A publish that fails has the link, and
   one that works does not.
5. **The first step** keeps the handle when the answer changes, and sends
   `repository create` or `repository init` to match it.
6. **Accessibility:** the question is a `fieldset` with a `legend`, and the
   results are announced.

## Docs and skills

1. **README:** "Without the GitHub command-line tool", the command list, the
   item on `repository publish`, and "The local app".
2. **Other documents:** `docs/walkthrough.md`, where someone sets up and where
   Phil publishes, and `site/verbs.ts`.
3. **Skills:** app and verbs. The app skill gets the rule that a new
   destination is an answer to the question in the first step and fills in the
   same card, and never a switch.

## Done when

1. Phil opens the profile page, presses "Test" under "Where you publish", and
   every check passes.
2. After Phil's address to push to is changed to a repository Phil cannot
   write to, "You can publish to it" fails, and says what to do.
3. `npm run check` passes.

## Result

1. **`destination`:** `src/destination.ts`, in `Status`.
2. **`repository test`:** `testDestination` in `src/troubleshoot.ts`, and for a
   static host `src/own/targettest.ts`, which #152 added.
3. **The card:** `app/web/Place.tsx`, with `Checks` from
   `app/web/Troubleshoot.tsx`.
4. **Publishing:** the address in the dialog of `app/web/Publish.tsx`, and `help`
   in `app/web/operations.ts` for the link, which leads to `TEST_PLACE` in
   `app/web/usePage.ts`.
5. **Setting up:** the question in `app/web/Profile.tsx`.

What differs from the plan:

1. The question has a third answer, "A bucket or a web server", because
   static-hosting was built first.
2. The dialog says "where anyone can read it" only when something public is in
   the publish. While the user is moving, it names both places, as before.
3. Everything typed is kept when the answer changes, and not only the handle.
   The handle is needed for GitHub alone, which names the repository after it.
   With the other answers it is filled in when the profile is made.
4. The card also shows for an SSH address that does not say where people read
   the user. It has the test and nothing to move, so that the link beside a
   failed publish always leads to a test.
5. The link is beside each publish that failed: of everything, of the profile,
   and at once.
6. The verbs skill needed no change: its rules for the network and for results
   covered `repository test`.
