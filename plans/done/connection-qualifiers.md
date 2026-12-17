# Say how well you know a connection

## Goal

A user can say in their profile how far they know and trust a connection, on
a scale of five steps. The reader shows that, for the user's own connections
and for the ghosts their connections follow, beside what it can work out: how
long one has followed the other, and how often they answered each other.

## Design

### Trust

1. A connection can have a `trust` field, a number from 1 to 5. "Connections"
   in the [format](../../docs/format.md) defines it.
2. It says how far the owner of the profile knows and trusts the person. It
   does not say what kind of relationship it is, such as friend or colleague.
   It is also no proof that anyone checked a public key.
3. The file holds the number and the app shows words, so the words can be
   improved or translated with no change to the format. New words must not
   change what a number means, because people have signed the numbers.

   | Number | To choose | About someone else |
   |--------|-----------|--------------------|
   | none   | Not said | Nothing is shown |
   | 1      | I know them slightly | Phil knows them slightly. |
   | 2      | I know them casually | Phil knows them casually. |
   | 3      | I know them solidly | Phil knows them solidly. |
   | 4      | I know them well | Phil knows them well. |
   | 5      | I have known and trusted them for a long time | Phil has known and trusted them for a long time. |

4. Nothing is chosen for the user, and "Not said" is never shown as a low
   step. No step is a bad word about someone. Bad words, and adding up what
   many people say, belong to [reputation](../todo/reputation.md).
5. Trust changes nothing else: not what is fetched, not the order of the feed
   and not who can read a private post.
6. It is public, for good. There is no private note. Beside the choice the
   app says: "Anyone can read this in your profile, and so can they. Older
   copies of your profile keep it after you change it."

### Reading and writing the field

1. `trust` becomes a known field: `Connection.trust` is the text as it was
   written, and it is written after `alias`. `trustOf` in `src/profile.ts`
   gives the number from 1 to 5, or undefined for any other text.
2. Any other text is ignored and kept. It must not make `parseConnection`
   fail, because that makes the whole profile invalid, and a newer tool may
   have written it.
3. Trust is only ever what this user chose. Text typed or pasted into the
   line in "Add connection" never sets it: `useConnectionLine` takes `trust`
   out of such text, and keeps what the user chose in the list. Otherwise a
   line that Phil sends with `trust=5` in it would speak for the reader. The
   line that the app offers for copying has no `trust`.

### Changing it

| Verb | Input | Result | Command |
|------|-------|--------|---------|
| `connection create` | also `trust`, optional | as now | `connection create <location> --trust <1-5>` |
| `connection edit` | `name`, and `trust`: 1 to 5, or `null` to take it out | `Connections` | `connection edit <name or public key> --trust <1-5, or none>` |

1. `connection edit` is new. It changes only that field of that line, and
   keeps the place of the line and every field it does not know.
   `editOwnConnection` in `src/own/profile.ts` does it through
   `changeProfile`, so it reads the profile under the lock.
2. When the trust is already what was asked, it writes nothing. When two
   connections have the name, it asks for a public key.
3. It has `publishes: "profile"`, as
   [publish-first-profile](publish-first-profile.md) defines, and so it is
   published at once. This is why that plan comes first: without it the
   button and its text would be wrong.
4. An alias cannot be changed with it. The alias names the folder of the copy,
   so that is other work.

### How long they have been connected

It is worked out from the history of the profile, and stored nowhere.

1. The profile of the user is in the history of `me/`, and the profile of a
   connection is in the history of their copy, which is a full clone. The
   line for a ghost is in the profile of the connection who follows them, so
   its history is there too, with no copy of the ghost.
2. `followedSince` in a new file, `src/since.ts`, takes a repository and a
   public key, and gives a time for each connection in that profile:
   1. It reads every version of `<public key>/profile.txt` in the commits
      that `HEAD` reaches, and the one on disk, which may not be published.
      `blobs` in `src/git.ts` reads them all in one run of git.
   2. It verifies each with `readProfile`. One that fails is left out.
   3. It puts them in the order of their `updated` time and walks back from
      the newest. The time for a key is the `updated` of the oldest version
      in the unbroken run that has a line for it. Someone who was removed and
      added again counts from the last time.
3. It uses `updated` and not the time of the commit, because `updated` is
   signed and stays when a repository moves to another host.
4. It is a claim and not proof. The owner can sign any time and rewrite the
   history. A profile whose history was lost gives a later day. The app shows
   a day and no time.
5. It keeps the result for the versions in history in memory, by repository
   and `HEAD`. The version on disk is read each time. It reads at most 1,000
   versions, and gives no time for a line that the oldest of them already has.
   Someone else decides how long their history is.
6. With no git history, or when git fails, there is no time and no error.

### How often they answered each other

1. It is plain counts, in the words that the ghost page has now: "You answered
   Phil 12 times, between 3 May and 9 December", and the same for Phil's
   answers to you. There is no score.
2. It counts the latest version of each reply and reaction whose first `ref`
   is an item by the other. That includes private ones that the user can open.
   It leaves out group messages and what was removed.
3. `tally` and `latestOf` move from `src/ghosts.ts` to `src/answers.ts`, and
   both pages use them.
4. Only the user sees the counts. They are never written or published.

### One connection

A new verb, `connection show`, gives what is known about one connection, with
no network. It is apart from `connection list`, which the app reads often and
which must stay quick.

| Verb | Input | Result | Command | Route |
|------|-------|--------|---------|-------|
| `connection show` | `name` | `ConnectionDetails` | `connection show <name or public key>` | `GET /api/connection/show` |

`ConnectionDetails` has:

1. `connection`: the `ConnectionView` that the list gives.
2. `since`: how long the user has followed them.
3. `theirs`: whether their profile has a line for the user, with its `trust`
   and `since`. Absent when their profile could not be read, because then
   nobody knows.
4. `answered` and `answers`: the counts, as `Answers`.

### What the pages show

1. **The table on the Connections page** gets a column, "Trust", after
   "Name". It has the words for the step, short: "Slightly", "Casually",
   "Solidly", "Well", "Long trusted". It is empty when nothing was said.
2. **The details of a connection**, which open from the table and from the
   feed, get:
   1. "You have followed Phil since 3 May 2026."
   2. "Phil has followed you since 9 May 2026.", "Phil follows you." when the
      time is not known, or "Phil does not follow you."
   3. What Phil says about the user, when Phil says it: "Phil knows you well."
   4. The two counts.
   5. A list, "How well you know them", with "Save and publish" and the text
      under "Trust" above. The button does nothing until the choice differs
      from what is saved. The dialog stays open while it saves, and shows an
      error there. What it says when it could not publish is as
      publish-first-profile has it.
3. **"Add a connection"** has the same list, optional and at "Not said", with
   the same text. The line shows what was chosen.
4. **The ghost page** says, for each connection who follows the ghost, the
   step and the time after the sentence that is there now: "Phil follows them
   as brianKantor. Phil knows them well. Phil has followed them since 3 May
   2026." It has no such words for anyone who does not follow them.
   `GhostView.line` and `FollowerView` get `trust` and `since` for this.
5. The list is a `select`, with a label. Each sentence is whole in the code
   for each step, so that it can be translated.

### What this gives away

1. The step is public and signed. The person it is about can read it, and can
   neither refuse it nor take it down.
2. Changing it makes a commit, so anyone can see when it went up or down.
3. The times were public already, in the history. The counts stay on the
   user's computer.

### Left out

1. The kind of a relationship, words of the user's own, and private notes.
2. Anything worked out from many people's trust.
3. Sorting or filtering by trust.

## Steps

1. `trust` in `src/profile.ts` and `src/connectionline.ts`.
2. `editOwnConnection`, `connection edit`, and `trust` in
   `connection create`, with their commands.
3. `src/since.ts`, with what it needs in `src/git.ts`.
4. `src/answers.ts`, and `connection show`.
5. `trust` and `since` in `ghost list`, and its command.
6. The app: the words in one file, the column, the details, the list in both
   places, and the ghost page.
7. A scenario in the walkthrough, and the documents.

## Tests

1. **The field:** each step is written and read back. `trust=9` and
   `trust=high` leave the profile valid, show nothing, and are still there
   after another change to the profile.
2. **`connection edit`** sets, changes and removes it, and keeps the order of
   the lines, unknown fields and the other connections. The same value again
   does not sign the profile again. It refuses 0, 6, 2.5, an unknown name and
   a name that two have.
3. **Publishing:** with a post waiting, a new step reaches the host and the
   post does not.
4. **A pasted line** with `trust=5` adds a connection with no trust, and does
   not change a step the user had chosen.
5. **Since:** the time is that of the version that first had the line. Someone
   removed and added again counts from the second time. A change to the bio or
   to the trust does not move it. A version with a bad signature is left out.
   A connection that is not published yet has a time. No history gives none.
   It finds the time for a ghost with no copy of the ghost.
6. **Counts:** replies and reactions each way, one for an item with two
   versions, with private ones that open, and without group messages.
7. **`connection show`** tells "does not follow you" from a profile that could
   not be read, and uses no network.
8. **The app:** the choice starts at what is saved, the text about who can
   read it is beside it, and the ghost page shows each follower's words as
   that follower's. The accessibility tests cover the new controls.

## Docs and skills

1. [docs/format.md](../../docs/format.md) has the field already, from the
   commit that added this plan.
2. **README:** "Following someone", "Trust", "Ghosts", the list of files and
   the commands.
3. **Skills:** connections, for `src/since.ts` and that a time is a claim;
   app, for a pasted line that never sets trust; front-end, for where the
   words are.
4. `site/verbs.ts`, for `connection edit` and `connection show`.
5. `docs/walkthrough.md`: Phil says how well they know Brian, and
   facetcounter-test, who follows Phil only, sees it on the ghost page.

## Done when

1. Phil chooses "I know them well" for Brian, presses "Save and publish", and
   facetcounter-test sees "philLapsley knows them well" on Phil's ghost page
   after a fetch.
2. Phil's details of Brian show since when each has followed the other, and how
   often each answered.
3. `npm run check` and `npm run walkthrough` pass.

## Result

1. `trust` is a known field of a `connection` line, kept as the text it was
   written, in `src/profile.ts`, with `trustOf` and `Trust`. The words for each
   step are in `src/trust.ts`, which the app and the command line share, and
   the sentence about who can read it is `TRUST_PUBLIC` in `src/privacy.ts`.
2. `connection edit` and `--trust` on `connection create` are in
   `src/verbs/connection.ts` and `src/cli.ts`, through `editOwnConnection` in
   `src/own/profile.ts`. `trustField` in `src/verbs/input.ts` checks the input.
3. `followedSince` is in `src/since.ts`. `blobs` was in `src/git.ts` already;
   `versionsOf` is new there, and lists the versions of one file in one run of
   git.
4. `tally` and `latestOf` moved to `src/answers.ts`, with `answersBetween`.
   `connection show` gives `ConnectionDetails`, in `src/views.ts`, with
   `theirs` as a `TheirLine`.
5. `ghost list` gives `trust` and `since` in `GhostView.line` and in each
   `FollowerView` of `others`. `followerView` in `src/feed.ts` gives `trust`
   too, so the feed's `followed` has it; only `ghost list` gives `since`.
6. The app: `app/web/Trust.tsx` has the list, `app/web/ConnectionDetails.tsx`
   the details and the form, `app/web/useTrustChoice.ts` the choice, and
   `useConnectionLine` keeps `trust` apart from the typed line, with
   `withoutTrust` in `src/connectionline.ts`. The page of connections has the
   column, and the ghost page the sentences. `day` in `app/web/common.tsx`
   formats a day with no time.
7. Scenario 37 in `docs/walkthrough.md` and `scripts/walkthrough.ts`.

What differs from the plan:

1. `theirs.trust`, `GhostView.line.trust` and `FollowerView.trust` are the
   step, and absent for text that means no step, so the page needs no
   `trustOf`. The line in `ConnectionView` keeps the text.
2. The counts in the details use `answersInWords` from the ghost page, which
   gives a date and a time, so that both pages say it in the same words.
3. A group message has no `ref`, so it never answers anyone. `answersBetween`
   leaves messages out all the same.
4. In the walkthrough facetcounter-test calls Phil "phil", so the ghost page says
   "phil knows them well." and not "philLapsley knows them well."
5. The connections skill is past 150 lines with its new section. It could be
   split, with ghosts and groups in a skill of their own.
