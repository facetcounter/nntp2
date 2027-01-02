# Host guests in any bucket you have

## Goal

Someone who publishes at GitHub, on their own web server or anywhere else can host guests
from the app, in a bucket that they have at Amazon S3 or Backblaze B2. They sign in, pick
the bucket from a list, and the app remembers which one it was. Until now the app offered
this only when the user's own place was the bucket.

## Design

"Hosting content for guests" in the [README](../../../README.md#hosting-content-for-guests)
says what hosting guests is, and [shared-place](../done/shared-place.md) how it is built.
The names and places in the page are those of [gear-menu](../done/gear-menu.md). This plan
has only what changes.

### What was decided

The user decided these on 2027-01-01.

1. "Set up content hosting for guests" is always in "Where you publish", whatever the
   user's own place is.
2. The user types neither the bucket nor the region. The panel asks for the sign-in
   first, lists the buckets of that account, and the region comes from the host. When the
   sign-in may not list buckets, there is a box for the name, and at Amazon one for the
   region. When the user's own place is a bucket at that host, it is offered first.
3. The host, the bucket and the region are kept in the private memory, with the name of
   the profile at Amazon, so that the panel opens on them and one press signs in. "Use
   another bucket" changes them. The sign-in itself is still kept nowhere.
4. nntp2 does not make the bucket. It has to exist, and people have to be able to read it.
5. The command line works as it did. A verb of `guest` that names no bucket takes the
   remembered one only when the user's own place is not one at that host.

### The list of buckets

1. The verb is `bucket list`, with `host` and a sign-in as the verbs of `guest` take it.
   It gives `who`, and `buckets`, each with its `bucket` and `region`. It changes nothing
   and uses the network. Without `buckets` in the result the sign-in may not list them.
2. At Amazon it asks `sts` who is signed in, and then `ListBuckets` in `us-east-1`, which
   lists those of every region. Amazon gives the region of each only when the request has
   a parameter, so it always sends `max-buckets`. Only `AccessDenied` means that the
   sign-in may not list. Any other refusal is an error.
3. At Backblaze an account has one region, which the answer to the sign-in gives. A key
   that is held to some buckets may not ask for all, and the same answer names them.

### What is remembered

One preference, `guest-bucket`, in the part `preferences` of the private memory. Its value
is JSON with `host`, `bucket`, `region` and `signIn`, which is `aws-profile:<profile>` or
missing. They are one value because one is wrong without the others.
`src/guests/remembered.ts` writes and reads it. It writes these four names and no other,
and takes no `signIn` that is not a profile. It is kept once the host has listed the
guests of the bucket, or once the lines to copy were made for it. A key that was pasted
the last time leaves no profile.

What is asked of the host after the sign-in names the bucket that the list is from, which
the open panel holds. Another window can change what is remembered meanwhile, and a press
on "Stop" must not go to that bucket.

## Steps

1. `bucket list` with its stand-ins, command and route.
2. `src/guests/remembered.ts`, and the bucket that the verbs of `guest` take without one.
3. `shareable` in `Destination`, with the bucket, in place of `shareableAt`.
4. The panel: the host, the sign-in, the list, and the boxes when there is none.
5. The README, the skills and `site/verbs.ts`.

## Tests

1. At each host the list has each bucket with its region, over more than one page. A
   sign-in that may not list gives none and no error, and a wrong one is an error.
2. The list gives nothing of the sign-in back, and refuses the user's own private key.
3. The remembered bucket reads back the same. Anything else in its place is no bucket,
   and a key that is handed over is not written.
4. A verb of `guest` takes the bucket of the own place first, then the remembered one at
   that host, and refuses without either.
5. In the page: the button is there at GitHub, the own bucket is first, the boxes show
   when there is no list, and the next time the panel signs in with one press. The
   private memory has no key id and no secret after any of it.

## Docs and skills

1. README: "Hosting content for guests", "Private memory", the commands, "The local app".
2. The [app skill](../../../.claude/skills/app/SKILL.md), rule 3 under "Security", and the
   [verbs skill](../../../.claude/skills/verbs/SKILL.md).
3. `site/verbs.ts`.

## Done when

Phil, who publishes at GitHub, opens "Set up content hosting for guests", signs in, picks a
bucket and makes a code. The next time the panel opens on that bucket. `npm run check`
passes.

## Result

Built as planned on 2027-01-01, against the stand-ins in `test/guesthosts.ts`. Nobody has
tried it with a real account at either host, and the forms of both lists are from what the
hosts document.

1. `src/verbs/bucket.ts` is `bucket list`. `awsAccount` and `backblazeAccount` in
   `src/guests/` are what it asks, and `bucketOf` in `src/verbs/guest.ts` falls back on the
   remembered bucket.
2. `src/guests/remembered.ts` is the one value in the private memory, and
   `app/web/useGuestBucket.ts` reads and changes it in the page.
3. `app/web/SharePlace.tsx` has the panel, `PickBucket.tsx` the list, `BucketFields.tsx` the
   boxes, which `ConnectPlace.tsx` uses for its region too, and `useGuests.ts` the state.

What differs from the plan, or is more than it says:

1. At Backblaze a key without the right `listBuckets` is refused at the sign-in, with no
   box for the name. The verbs of `guest` need that right to find the bucket, so the box
   would lead nowhere. It shows when Backblaze does not say what the key may do and then
   refuses the list.
2. "Show me the commands instead" has boxes for the bucket and the region, filled in with
   what is known. nntp2 asks nobody there, so it has no list.
3. When Amazon lists a bucket without its region, there is a box for the region.
4. The own bucket is offered only when it is in the account that signed in.
