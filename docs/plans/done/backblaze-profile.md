# Sign in to Backblaze with a profile of Amazon's tool

## Goal

Someone who hosts guests in a bucket at Backblaze B2 signs in with one press, or with one
option of a command, and no longer pastes a key each time. They put the key in a profile of
Amazon's command-line tool once, as they can for Amazon S3.

## Design

"Hosting content for guests" in the [README](../../../README.md#hosting-content-for-guests)
says what hosting guests is and how such a profile is made. [shared-place](shared-place.md),
[guests-in-any-bucket](guests-in-any-bucket.md) and
[every-guest-bucket](every-guest-bucket.md) say how it is built. This plan has only what
changes.

### What was decided

The user decided these on 2027-01-01.

1. `aws-profile:<profile>` is a sign-in at Backblaze too, in every verb of `guest` that
   takes a sign-in and in `bucket list`. Backblaze has no sign-in of its own that a tool can
   borrow, and takes the same key id and key over Amazon's protocol, so a profile can hold
   them. `keyFromTool` gets the key, as at Amazon.
2. In the app, "Look on this computer" and the choice of a profile show at Backblaze, and
   the private memory keeps the name of the profile for a bucket there. A key, a secret and
   a code are still kept nowhere.
3. A profile does not say which host its key is for. The page and the errors say what
   happened when it is for the other one. A key goes to no host but the one the user chose.
4. The README says how to make the profile, that it leaves a key that lasts in a plain
   file, and to keep there a key with only the six rights that hosting guests needs.
5. Nothing reads the file of Backblaze's own tool, `b2`.
6. A pasted key whose key id looks like one of Amazon is refused at Backblaze too, before
   anything is sent. The user decided this after the rest was built, on the same day.

### A key for the other host

1. At Backblaze, a key whose key id looks like one of Amazon (`AWS_KEY_ID`) is refused
   before anything is sent: the sign-in there would send the secret itself. So is one with a
   token, because Backblaze's own API takes none. A profile and a pasted key go through the
   same check, and so does the key that `guest code` asks for.
2. At Amazon the key is tried. A request there is signed, and never has the secret in it.
   What a key id of Backblaze looks like is not documented, so nntp2 does not guess from it.
3. When a host answers and refuses the key of a profile, and the key id does not look like
   one of Amazon, the message adds that the key can be for another host. It adds nothing
   when the host could not be reached, or when the key was pasted.

## Steps

1. `signInFields`, `keyFor` and a new `whoIs` in `src/verbs/guest.ts`, and `bucket list`.
2. `src/guests/remembered.ts` keeps a profile at both hosts.
3. The panel in `app/web/SharePlace.tsx`.
4. The README and the verbs skill.

## Tests

1. With a profile, each verb works at Backblaze, and the memory has its name and no key.
2. A key of Amazon, or one with a token, is refused at Backblaze with no request sent. The same
   holds for a pasted key of Amazon, in every verb that takes one.
3. A key that either host refuses gives the reason, with no part of the key in it. A key
   that is surely of Amazon, a pasted one and a host that is away give no such reason.
4. In the page, a profile signs in at Backblaze, and the next time one press does.

## Docs and skills

1. README: "Hosting content for guests" and "Private memory".
2. The [verbs skill](../../../.claude/skills/verbs/SKILL.md), rule 8 on sign-ins.

## Done when

Phil runs `aws configure --profile b2`, picks that profile at Backblaze in the app, and the
next time presses only "Test". `npm run check` passes.

## Result

Built as planned on 2027-01-01, against the stand-ins in `test/guesthosts.ts` and one for
Amazon's tool. Nobody has tried it with a real account, a real profile or the real tool.

1. `src/verbs/guest.ts`, `src/verbs/bucket.ts`, `src/signins.ts`, `src/guests/backblaze.ts`
   and `src/guests/remembered.ts` have the change, and `app/web/SharePlace.tsx` the panel.
2. The tests are in `test/guest.test.ts`, `app/web/SharePlace.test.tsx` and
   `app/web/guestText.test.ts`.

What is more than the plan says:

1. Backblaze documents that `writeKeys` gives full access to the account, and that a key
   held to a bucket cannot have it. The README says so beside the advice: such a key can be
   deleted on its own, and is not a weak one.
2. Backblaze's pages offer no choice of single rights for a key, by its documents. The hint
   over the two boxes said that such a key is made there, and now points to the README, which
   has the command of `b2`.
3. When the tool gives no key for a profile at Backblaze, the message says
   `aws configure`, and not `aws login`.
4. `npm run check` was not run as a whole: the tests of the changed files, lint and types
   were.
