# See every bucket you host guests in, before any sign-in

## Goal

Someone who hosts guests in more than one bucket, in more than one account or at both
Amazon S3 and Backblaze B2, opens "Content hosting for guests" and sees all of them at
once, each with its guests, before signing in anywhere. A "Test" beside each bucket signs
in there, and what can be done to the bucket and its guests appears once the test works.
Until now the panel remembered one bucket and showed nothing of it until after a sign-in,
so the user had to know which account to sign in to before the app told them anything.

## Design

"Hosting content for guests" in the [README](../../../README.md#hosting-content-for-guests)
says what hosting guests is. [shared-place](shared-place.md) and
[guests-in-any-bucket](guests-in-any-bucket.md) say how it is built. This plan has
only what changes.

The user approved this mockup on 2027-01-01, and it is what the panel looks like:
https://claude.ai/artifact/N11vqf4sMZtZ92ch69RHua

### What was decided

The user decided 1 to 8 on 2027-01-01. 9 and 10 were decided while planning, and the user
confirmed both on 2027-01-01, once they were built.

1. The panel opens on a list of every bucket that the private memory has, before anything
   asks a host. Each header has the bucket, the host, the region, which sign-in it takes
   (the name of a profile at Amazon, or "a pasted key") and how many guests it has.
2. A header opens to the guests as they were remembered: the label, the folder and when
   the code was made, under a line that says when the host was last asked. A guest has no
   control until the test of its bucket works.
3. The labels and folders of guests are kept in the private memory.
4. Each header has "not tested" and `[Test]`. With a remembered profile at Amazon, one
   press signs in. Without one, it opens the two boxes for a key under that header, with
   the one filled button, "Test the sign-in".
5. After a test that works the header says "works as" and who is signed in, with
   `[Forget the sign-in]`. The bucket gains `[New guest]`, `[Ask for sizes]` and
   `[Show me the commands instead]`. Each guest gains `[Stop]`, or `[New code]` and
   `[Remove files]` when its code has ended. The public keys, the sizes and the warning
   that a code may have been passed on show only then, because only the host knows them.
6. A test that fails leaves the host's reason beside the header as an error, with `[Test]`
   again and `[Use another key]`, which opens the two boxes.
7. When a test works and the host's list differs from what was remembered, one line under
   the header says what changed, such as "1 guest is new since 30 Dec 2026, and 1 is
   gone", until the panel closes. The host's list then replaces what was remembered.
8. Every bucket has `[Forget this bucket]`, tested or not. It takes the bucket out of the
   private memory and changes nothing at the host, and it says so before it does it. A
   bucket with no guests left stays until it is forgotten.
9. More than one bucket can be signed in at once. Each sign-in lasts until the page
   closes and is kept nowhere, as now. `[Forget every sign-in]` is under the list.
10. On the command line, a verb of `guest` that names no bucket takes the bucket of the
    user's own place first, as now, and then the remembered one at that host when there
    is exactly one. With several it refuses, and names them.

### What is remembered

One preference, `guest-buckets`, in the part `preferences` of the private memory, replaces
`guest-bucket`. Its value is JSON: a list, and each entry has `host`, `bucket`, `region`
and `signIn` as the one value had them, `asked`, which is when the host last listed the
guests, and `guests`, each with `folder`, `label` and `made`. `label` and `made` are
missing where the host gave none.

1. `src/guests/remembered.ts` writes and reads it. It writes these names and no other,
   takes no `signIn` that is not a profile, and drops an entry or a guest that is not
   well formed without losing the rest.
2. A memory that has only `guest-bucket` reads as a list of that one bucket, with no
   guests and no `asked`. The first write puts the list in `guest-buckets` and takes
   `guest-bucket` out. The [structure skill](../../../.claude/skills/structure/SKILL.md)
   says what an older file is owed in alpha.
3. A bucket is added, or its entry replaced, when the host has listed its guests or the
   lines to copy were made for it, as now. Making a guest, stopping a code and removing
   files each change the entry from what the host then says.
4. Two buckets are the same when `host` and `bucket` are. The list is in the order that
   the buckets were added.
5. Nothing in it is a key id, a secret or a code.

### The panel

1. `useGuests` holds one sign-in and one list. It holds one of each for every bucket,
   keyed by host and bucket, and what is asked of a host names the bucket of the header
   that was pressed, as "What is remembered" in guests-in-any-bucket requires.
2. `[Host guests in another bucket]`, under the list, is the sign-in and the list of
   buckets that the panel has now. With nothing remembered the panel opens on it, under
   the text that says what hosting guests means.
3. "Show me the commands instead" asks nobody, so a bucket it was used for has no guests
   in the memory until a test works.
4. One thing at most is filled on the screen, as the
   [ui skill](../../../.claude/skills/ui/SKILL.md) says: "Test the sign-in" while its boxes
   are open. Open a second pair of boxes and the first closes.

## Steps

1. `src/guests/remembered.ts`: the list, the guests in it, and reading the older value.
2. The verbs of `guest`: keep the list current after each, and the bucket that one takes
   without a name. A verb that gives the list to the page, if `memory` does not already.
3. `useGuests` and `useGuestBucket`: a sign-in and a list of guests for each bucket.
4. The panel: the list of buckets, the headers, opening one, and the guests as
   remembered.
5. `[Test]`, the boxes, a test that fails, and what a bucket and a guest gain when it
   works.
6. The line that says what changed, `[Forget this bucket]`, `[Forget every sign-in]` and
   `[Host guests in another bucket]`.
7. The README, the skills, `site/verbs.ts` and scenario 57 of the walkthrough.

## Tests

1. The list reads back the same. An entry that is not well formed is dropped and the
   rest stay. A key that is handed over is not written, and neither is a code.
2. A memory with only `guest-bucket` gives one bucket, and after a write has
   `guest-buckets` and no `guest-bucket`.
3. A verb of `guest` with no bucket takes the own place first, then the one remembered at
   that host, and refuses with the names when there are several.
4. In the page, with two buckets at Amazon and one at Backblaze remembered: all three
   show before any request to a host, and one opens to its guests with no control on
   them.
5. `[Test]` with a profile signs in with one press. Without one it opens the boxes. After
   it works the controls of 5 under "What was decided" are there, on that bucket only.
6. A test that fails shows the reason, `[Test]` and `[Use another key]`, and no control
   on a guest.
7. A host's list with one guest more and one fewer than remembered shows the line, and
   the memory then has the host's list.
8. `[Forget this bucket]` asks, takes the bucket out of the memory and sends nothing to
   the host. Two buckets signed in at once each stop the right guest.
9. The private memory has no key id, no secret and no code after any of it.
10. `app/web/accessibility.test.tsx` covers the list, an open bucket and the boxes.

## Docs and skills

1. README: "Hosting content for guests", "Private memory", the commands, "The local app".
2. The [app skill](../../../.claude/skills/app/SKILL.md) and the
   [verbs skill](../../../.claude/skills/verbs/SKILL.md), where they name the one bucket.
3. `site/verbs.ts`, and `docs/walkthrough.md` with `scripts/walkthrough.ts`.

## Done when

Phil, who has hosted guests in two buckets at Amazon under two profiles and in one at
Backblaze, opens "Content hosting for guests" and sees the three with their guests. He
tests one, stops a code there, and the other two still say "not tested". `npm run check`
passes.

## Result

Built on 2027-01-01, all seven steps. All of it ran against the stand-ins for the hosts in
`test/guesthosts.ts`. Nobody has tried it with a real account at Amazon S3 or Backblaze B2.

What was built, and where:

1. `src/guests/remembered.ts` has the list, reads the older value and says what differs
   between two lists.
2. `src/verbs/guest.ts` writes the list after each verb, and chooses or refuses a bucket when
   none is named. The page does not write it, so guests that are hosted from the command line
   show in the panel too, and `guest list` counts as a verb that changes something. When the
   memory cannot be written the verb still succeeds, and says so in `memoryProblem`.
3. `app/web/SharePlace.tsx` is the list, `GuestBucketRow.tsx` one bucket in it, and
   `guestText.ts` its words. `useGuests.ts` holds a sign-in and a list of guests for each
   bucket. `ui/Fold.tsx` is a new piece that opens and closes a thing in a list.
4. `useGuestBucket.ts` forgets a bucket from the list as the memory has it just before the
   write, so what a command added meanwhile stays. For this `useChangePreferences` in
   `queries.ts` also takes a function.
5. The user decided on 2027-01-01, after the review, to refuse what can be a key pasted
   in the wrong box, so that it is not remembered. `bucketOf` in `src/verbs/guest.ts`
   refuses capitals in the name of a new bucket at Amazon, and at both hosts a name like a key id of Amazon: `AKIA` or `ASIA` and 16
   capitals or digits. `guest create` refuses a label like that. It is refused before a host is
   asked, and the message does not repeat it. A bucket that is remembered already, or is the
   user's own place, is still taken.
6. The tests are `test/guest.test.ts`, and in `app/web/` `SharePlace.test.tsx`,
   `guestText.test.ts`, `ui/Fold.test.tsx` and `accessibility.test.tsx`.

What differs from the plan:

1. Scenario 57 of the walkthrough hosts no guests and tests no sign-in, because that needs an
   account. Phil gets two buckets into the list with "Show me the commands instead", which
   asks nobody. Both are at Amazon, because Backblaze has no such commands.
2. After a guest is made, the memory has their label and folder and no time. The next test or
   list brings the time.
3. The line that says what changed also counts codes that ended and codes that were renewed.
   It writes a day as the app does, "December 30, 2026". A later test that finds another
   difference puts its own line in its place.
4. `[Forget this bucket]` is inside an open bucket, under its guests.
