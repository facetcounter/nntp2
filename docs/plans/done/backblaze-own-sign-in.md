# Host guests at Backblaze in three steps

## Goal

Someone who wants to host friends makes a Backblaze account for nothing else, copies its master
application key, and pastes it in nntp2 once. nntp2 makes the bucket and a key of its own, and
asks for nothing more. After that a guest is a name, one press and a code to send.

## Design

"Hosting content for guests" in the [README](../../../README.md#hosting-content-for-guests)
says what hosting guests is. [shared-place](../done/shared-place.md),
[guests-in-any-bucket](../done/guests-in-any-bucket.md),
[every-guest-bucket](../done/every-guest-bucket.md) and
[backblaze-profile](../done/backblaze-profile.md) say how it is built. This plan has only
what changes. The README describes what is built, and changes with the code.

### Why

backblaze-profile let a profile of Amazon's tool hold a Backblaze key. The user set it up with
a real account on 2027-01-01. It worked, and it took two command-line tools, five commands and a
bucket made by hand.

### What was decided

The user said on 2027-01-01: "assume someone makes a backblaze account only for this and will
kill the entire account if anything goes wrong. What makes the rest of the process easiest for
them". These follow from that, and were settled the same day.

1. The setup is three steps: make the account, copy the master key, paste it. nntp2 asks for
   nothing else, and nobody makes, names or picks a bucket.
2. nntp2 makes the bucket, public, under a name of its own.
3. nntp2 makes a key of its own, keeps it, and forgets the master key.
4. The kept key is in a file of nntp2's own in the home directory. It has no end date, so nothing
   is renewed. The private memory has nothing of it.
5. One Backblaze account for each user of a computer.
6. The app has no second way to sign in at Backblaze.
7. In place of warnings there is one plain sentence, under "What the page says".
8. Stopping a code and removing files are one press each.
9. An account that is used for other things goes the other way, by hand, with commands.
10. Amazon S3 stays as it is: a profile of Amazon's tool, or a pasted key.

### The rule that this changes

shared-place decided that a sign-in which makes keys "is used for the one command and never kept",
because "making keys is a larger right than publishing". **For Backblaze this is changed on
purpose.** For Amazon it stays.

Backblaze says that `writeKeys` "grants full access to the Backblaze B2 account", and does not
allow it in a key held to one bucket. So the kept key is as strong as the account. Whoever copies
the file has the account, and so does any program that runs as the user. That is why the account
is for this alone: what can be lost is what the guests published, and the money that the account
can be charged.

### What a new account needs

| | Documented | Seen with a real account |
|---|---|---|
| A verified email address, before the first public bucket | yes | no |
| "A payment history on file, or use the credit card form to pay a small fee that is credited to your account balance", before the first public bucket | yes, for a bucket made in the pages | no |
| The same two for a public bucket that is made over the API | no | no |
| How much the fee is | no | no |
| The region is chosen when the account is made, and cannot be changed | yes | no |
| The master key is shown only when it is generated, and a new one ends the old one | yes | the first half |
| A change to keys can take a few minutes, and making a bucket public up to ten | yes | no |

1. The API documents the refusals `email_not_verified` and `no_payment_history`, and describes
   them only for replication. That a public bucket gives the same ones is a guess. nntp2 knows both
   codes, and shows any other refusal as Backblaze words it.
2. Where a new account finds the credit card form is not documented, other than while making a
   public bucket in the pages. Somebody may thus have made a bucket there before they come to
   nntp2. So nntp2 does not refuse an account that has other buckets. It leaves them alone.

Read on 2027-01-01, in Backblaze's documents: "Enable Backblaze B2", "Create and Manage Buckets",
"Application Keys", "Create and Manage App Keys", "Application Key Capabilities", "Data Regions",
"Lifecycle Rules", "Data Caps and Alerts", the two on cancelling and deleting an account, and v4 of
`b2_authorize_account`, `b2_create_bucket`, `b2_list_buckets`, `b2_create_key`, `b2_list_keys` and
`b2_delete_key`.

### The bucket

1. **Its name** is `nntp2-guests-<12 random hex>`. No two buckets in the world may share a name, and
   this one is in the address of every guest, so it says nothing of who hosts. It has only small
   letters, digits and hyphens, and does not start with `b2-`, which Backblaze keeps for itself.
   When Backblaze answers `duplicate_bucket_name`, nntp2 tries another, three times in all.
2. **It is set to** `bucketType: "allPublic"`, and one lifecycle rule for every file
   (`fileNamePrefix: ""`): `daysFromHidingToDeleting: 1` and
   `daysFromStartingToCancelingUnfinishedLargeFiles: 1`. Backblaze keeps the older versions of a
   file that was replaced or deleted, and a publish replaces the index each time. Without the rule
   the user pays for all of them. Nothing else is set: no Object Lock and no CORS.
3. **When there is one already**, it is used. That is a bucket whose whole name has this form, in
   the list of the account. This is how a second computer, or a sign-in made anew, finds the guests
   again. If it is private, it is made public, and the result says so in `note`. Its rules stay.
4. **When there are several**, which takes two computers at the same moment or a hand, take the
   first by name that has a guest's key, or else the first by name.
5. When the answer to `b2_create_bucket` is lost, look for the name in the list before making
   another.

### The verbs

The thing is `hosting`, in a new `src/verbs/hosting.ts`: what the user has set up at a host to
host guests. All three take `host`, which is `backblaze` alone.

**`hosting create`** takes `keyId` and `secret`. The command is `nntp2 hosting create backblaze`. It
says the three steps, and asks for both values without showing them. It changes something, uses
the network and publishes nothing.

1. Check the two values with `refusePasted` in `src/verbs/guest.ts`: not the user's own private key,
   and no key id that looks like one of Amazon. Otherwise nothing is sent.
2. Sign in. Refuse a key without `writeBuckets` and the six rights of `NEEDS` in
   `src/guests/backblaze.ts`: "that is not a master application key". When a file is there for
   another account, refuse, and say to run `hosting remove` first.
3. Take the lock on the file, and find out that the folder can be written.
4. Find the bucket or make it, as above.
5. Call `b2_create_key` once, with the six rights, no bucket, no end, and the name
   `nntp2-hosting-<8 random hex>`. When it fails, look for that name in `b2_list_keys` and delete it,
   because the answer can be lost after the key was made. When that fails too, the message has the
   name to delete.
6. Write the file at once. If that fails, delete the new key.
7. Sign in with the new key, with `waitFor` in `src/connect/host.ts`. When Backblaze does not take it
   yet, a `note` says to try again in a few minutes.
8. When the file had an older key of this account, delete that one. A failure is a `note` with its
   name.

The result has the bucket, its address, the name of the key, the path of the file, and `note`. It
has no part of either key, and no key id.

The master key and its session are variables of this one call. They are in no file, environment,
private memory, result, message or log. The master key goes on working at Backblaze, and nntp2
cannot end it. Generating another ends it, and not the kept key, by Backblaze's documents.

The bucket stays when a later step fails. It is empty, and the next try uses it.

**`hosting show`** reads the file and gives the same, or that there is none. It asks no host.

**`hosting remove`** takes the sign-in away. The command is `nntp2 hosting remove backblaze`.

1. Delete the kept key at Backblaze, signed in with itself, and then the file.
2. When Backblaze no longer takes the key, delete the file and say so.
3. When Backblaze cannot be reached, or does not let a key delete itself, change nothing and give a
   `question`: take it away here alone? It has the name of the key to delete in Backblaze's pages.
   `confirm: true` is the yes.

**What is left at Backblaze then:** the bucket, what the guests published, which people go on
reading and the user goes on paying for, and the keys of the guests. Their codes should go on
working. Nothing documented says so for a key whose maker was deleted. The result says that to end
all of it, the account is deleted in Backblaze's pages.

### The file

There is no `~/.backblaze`. The `b2` tool has `~/.b2_account_info`, an SQLite file in a private
format with one sign-in in it, which nntp2 neither reads nor writes. It also reads no
`B2_APPLICATION_KEY_ID` and no `B2_APPLICATION_KEY` from the environment.

1. The file is `~/.nntp2/backblaze.json`. `hosting.dir` in `config/default.json` is `~/.nntp2`, and
   `NNTP2_HOSTING_DIR` sets it. `resolvePath` in `src/config.ts` expands the `~`. A folder in the
   content repository is refused.
2. It holds `accountId`, `keyId`, `key`, `name`, `bucket`, `bucketId` and `made`, an ISO time in UTC.
   `src/guests/kept.ts` alone reads and writes it. One of another shape is an error that names the
   file and repeats nothing of it, and is not written over.
3. The folder is `0700`, and the file `0600` from before it holds anything, with
   `ownerOnlyOnWindows` on Windows. It is put in place whole, with `replacePrivately`, which moves
   out of `src/dotenv.ts` so that both use it. The lock is `holdingLock`, on `backblaze.json.lock`.
4. A `.gitignore` with `*` in the folder keeps it out of a repository that someone made of their
   home directory.
5. It belongs to the user of the computer, and not to an identity. Every checkout finds the same one,
   so simulations, the walkthrough and tests each set a folder of their own.

### The verbs of `guest`, at Backblaze

1. `guest create`, `list`, `stop` and `remove` read the file each time, and work in its bucket.
   Without a file they refuse: "nntp2 is not set up to host guests at Backblaze on this computer. Run
   "nntp2 hosting create backblaze", or press "Host guests at Backblaze" in the app."
2. `signIn`, `keyId`, `secret`, `bucket` and `region` are refused there, before anything is sent. What
   was given is not repeated. `bucket` has one use, under "By hand".
3. `guest create` does not read a file as anyone would there, because a new bucket has none. It goes
   by `bucketType` in the answer of `b2_list_buckets`, which `findBucket` asks for already, and
   refuses a bucket that is not `allPublic`: run `hosting create` again. The guest's computer
   still reads through the public address before it keeps the code.
4. `bucket list` is for Amazon alone. There is no bucket to pick at Backblaze.
5. When Backblaze refuses the kept key, the message is: "Backblaze no longer takes the key that
   nntp2 made. It may have been deleted in Backblaze's pages. Set up hosting again with a master
   application key: your bucket and your guests are found again." Only a 401 to
   `b2_authorize_account` means this. `NotAllowed` is also thrown for a 403, which a daily cap gives.
   The file stays.

### What the page says

In the tab "Content hosting for guests", two buttons take the place of "Host guests in another
bucket" and its choice of a host: "Host guests at Backblaze", first, and "Host guests at Amazon S3",
which opens what there is for Amazon now. The first goes once it is set up.

"Host guests at Backblaze" opens one form. Above its two boxes:

> 1. **Make a Backblaze account for this alone.** Backblaze asks you to verify your email address,
>    and to pay a small fee by card before it allows a public bucket. It credits the fee to your
>    account.
> 2. **Press "Generate New Master Application Key"** under "Application Keys" there, and copy the
>    two values. Backblaze shows the key only this once.
> 3. **Paste them here.** nntp2 makes the bucket, and a key of its own that it keeps on this
>    computer. It does not keep this one.
>
> This key can do anything in this Backblaze account. Use an account made only for this, and if
> anything goes wrong, delete the account.

1. "Backblaze account" links to `https://www.backblaze.com/sign-up/cloud-storage`, which Backblaze's
   own documents link to, and "Application Keys" to `https://secure.backblaze.com/app_keys.htm`.
2. The boxes are "keyID" and "applicationKey", the words that Backblaze uses for a new key. Check them
   against the pages at the first real try. Both hide what is typed. The button is "Set up".
3. **A try that fails keeps what was typed**, unlike the other forms for a sign-in. Backblaze shows
   the key once, and a refusal for the email or the fee sends the user away and back. The boxes are
   emptied when it worked, at "Cancel" and when the page is left. The query library forgets each
   request when it ends, as `useOnce` does.
4. For `email_not_verified` and `no_payment_history` the error says what to do at Backblaze, and then
   to press "Set up" again.
5. Under the form: "Have a bucket at Backblaze in an account that you use for other things? Make each
   guest's key yourself", with a link to "By hand" in the README.

Once it is set up:

1. The bucket is a row in the list like any other. Opening the tab asks Backblaze for its guests, with
   no press. At Amazon the tab still asks no host before "Test". When Backblaze cannot be
   reached, the remembered guests show with the error.
2. The row has "New guest" at once, and no "Test", "Forget the sign-in", "Use another key" or "Forget
   this bucket". "New guest" asks for the name, and "Make a code" gives the code with "Copy the code",
   as now.
3. "Stop" is one press, as now. "Remove files" is one press at Backblaze: the page sends
   `confirm: true` and shows no dialog. It is there for a whole folder only once its code has ended,
   and "New code" comes before it, in the place where "Stop" was. At Amazon it goes on asking, and so
   does the command at both hosts.
4. "Take the sign-in away" is at the end of the row. One dialog says what it ends and what is left at
   Backblaze, in the words of `hosting remove`.
5. On a computer without the file, a remembered bucket whose name has nntp2's form says "not set up on
   this computer", and "Host guests at Backblaze" is there.

`aboutBucket` in `guestText.ts` says "set up on this computer" at Backblaze, in place of "a pasted
key". The bucket and its guests are in the private memory as today, and nothing says there
that a sign-in exists.

### By hand, in an account that is used for other things

The key of a guest is made in Backblaze's pages, and nntp2 never has a key to the account. `guest
code backblaze` is built. What is new is that nntp2 makes up the folder and shows the values:

```
nntp2 guest create backblaze brian --commands --bucket <bucket>
```

1. It asks nobody, takes no sign-in, and keeps nothing. In `commands` it gives the fields of "Add a
   New Application Key" in Backblaze's pages, one on each line: the name `nntp2-guest-<folder>-brian`,
   access to the one bucket, "Read and Write", the file name prefix `guests/<folder>/`, and no
   duration. Then it prints the `guest code` line with the folder and the bucket, as it does for Amazon.
2. `bucket` is required, and `folder` can be given for a new key to a folder that is there. `list`,
   `stop` and `remove` go on refusing `commands` at Backblaze.
3. Such a bucket is not put in the private memory: nntp2 cannot look after it.
4. To end a code, the user deletes that key in Backblaze's pages.

**Listing, sizes and removing files** could be done in part with the key that the user publishes to
that bucket with. One made as "Read and Write" for one bucket was seen to have `listFiles`,
`readFiles`, `writeFiles` and `deleteFiles`, and no `writeKeys`, `deleteKeys` or `listKeys`. So the
folders, the public keys, the sizes and the removal of files would work. Labels, whether a code has
ended, and ending one would not, and `guest remove` today refuses a folder that still has a key,
which nobody could check. That is another set of rights and another list, and no small part. It is
left to [guests-made-by-hand](../todo/guests-made-by-hand.md).

### A bucket at Backblaze from before

A bucket that is remembered there, whose name does not have nntp2's form, is one that the user made
themselves.

1. Its row stays, with the guests as they were remembered, and no button but "Forget this bucket". It
   says: "nntp2 no longer looks after guests in this bucket. Their codes go on working. To end one,
   delete its key in Backblaze's pages: it is called nntp2-guest-, the folder and the name."
2. The name of a profile is passed over when it is read, and the next write leaves it out, as before
   backblaze-profile. An older nntp2 on another computer can put it back, and it is passed over again.
3. nntp2 does not take such a bucket over, also when it is in the account that is set up.
4. nntp2 changes nothing in `~/.aws`. The README says to delete the key that was made with `b2`, and to
   take its profile out of `~/.aws/credentials`.

### What of backblaze-profile goes, and what stays

Goes:

1. `aws-profile:<profile>` at Backblaze in every verb, and the `host` that `keyFromTool` in
   `src/signins.ts` got for its message.
2. "Look on this computer" at Backblaze in `SharePlace.tsx`, and the Backblaze half of `KeyBoxes` in
   `GuestBucketRow.tsx`. With them go the pasted key there and `backblazeAccount`.
3. In `refuseForBackblaze`, the refusal of a key with a token: only a profile could give one.
4. In the README, "A Backblaze key in a profile".

Stays:

1. Backblaze is sent no key whose key id looks like one of Amazon, in `hosting create` and in `guest
   code`.
2. `whoIs` at Amazon, which says that the refused key of a profile can be for another host. Whoever
   followed backblaze-profile still has such a profile.
3. `NotAllowed`, which now also has the status and the code.

### Left out

1. Looking after guests whose keys were made by hand: guests-made-by-hand, above.
2. Setting a daily cap at Backblaze. By its documents, without one "unlimited charges can accrue". The
   README says where to set it, and the API that nntp2 uses was not seen to offer it.
3. Deleting the bucket or the account from nntp2.

## Steps

1. `hosting.dir` in the configuration. `scripts/sim.sh`, for simulations and for experiments, the
   walkthrough and the tests each set a folder of their own.
2. Move `replacePrivately` out of `src/dotenv.ts`, and write `src/guests/kept.ts`.
3. In `src/guests/backblaze.ts`: find or make the bucket, make and delete a hosting key, and give the
   status and the code of a refusal. Teach the stand-in in `test/guesthosts.ts` buckets with a type, the
   refusals above, a second key that may ask for everything, and one that is not taken yet.
4. The three verbs of `hosting`, with their commands and routes.
5. The verbs of `guest` read the file at Backblaze. `bucket list` is for Amazon alone. Take out what
   goes.
6. `guest create backblaze --commands`.
7. `src/guests/remembered.ts` leaves out a profile at Backblaze.
8. The page.
9. The README, the skills and `site/verbs.ts`.
10. Put "What a review should ask" in [shared-place-review](../reviews/shared-place-review.md).

## Tests

1. `hosting create` in an empty account makes one public bucket with the name and the rule above, and
   one key with exactly the six rights, no bucket and no end.
2. With a bucket of nntp2's there, it makes none and finds its guests. A private one is made public. With
   several it takes the one with guests. Other buckets are not touched. A name that is taken, and an
   answer that is lost, end with one bucket.
3. Afterwards the master key and its token are in no file under the folder, `me/` or the checkout, and in
   no environment, result, message or log, also when Backblaze repeats what it was sent. The kept key is
   in the one file, and the private memory has nothing of either.
4. A key without one of the rights, one like Amazon's and the user's own private key make nothing. With the
   last two nothing is sent.
5. `email_not_verified` and `no_payment_history` each say what to do, leave no key, and the next try works.
6. When the folder cannot be written, nothing is made. When the write fails later, or the answer to
   `b2_create_key` is lost, the key is deleted, and when that fails the message has its name.
7. A second `hosting create` leaves one hosting key. For another account it changes nothing.
8. `hosting remove` deletes the key and the file, and leaves the bucket, the files and the guests' keys. With
   a key that is gone it deletes the file. With no network it asks, and without a yes changes nothing.
9. Each verb of `guest` works with no sign-in and no bucket in the request. Without a file, and with a key that
   is refused, each says what its message above says. A 403 for a cap does not.
10. A profile, a pasted key and a bucket are refused at Backblaze, with nothing sent or started. Every test of
    Amazon passes, unchanged but for the names of the buttons.
11. `guest create backblaze --commands` sends nothing, and a key with its values gives a code through `guest
    code`. Nothing is remembered.
12. The file and its folder are readable by the user alone. One of the wrong shape is not written over.
13. A bucket from before keeps its guests, loses its profile at the next write, and has only "Forget this
    bucket". One at Amazon keeps its profile.
14. In the page: the three steps and the sentence are there before the boxes. A try that failed keeps what was
    typed, and one that worked, "Cancel" and leaving do not. Opening the tab lists the guests. A name and one
    press give a code. "Stop" and "Remove files" are one press each at Backblaze, and "Remove files" asks at
    Amazon. Nothing of a key is in the browser's storage.

## Docs and skills

1. README: "Hosting content for guests" starts with the three steps and the sentence of the page, and has "By
   hand" and how the sign-in is taken away. "A Backblaze key in a profile" goes. Also "Configuration" and the
   commands.
2. The [verbs skill](../../../.claude/skills/verbs/SKILL.md), rule 8: at Amazon a sign-in is used once, at
   Backblaze a key is kept in one file, and there is no profile there.
3. The [structure skill](../../../.claude/skills/structure/SKILL.md), rules 5 and 6 under "Settings and
   secrets": `.env` is no longer the only place for a secret that is not the user's key.
4. The [app skill](../../../.claude/skills/app/SKILL.md), rule 3 under "Security": `POST
   /api/hosting/create` takes a sign-in, and the routes of `guest` take none at Backblaze. Also that its form
   keeps what was typed after a failure.
5. `site/verbs.ts`: the three new verbs, and what `guest create` and `bucket list` say of Backblaze.

## What a review should ask

A fault here costs the one who hosts their Backblaze account, and their guests what they published.

1. Whether the master key or its token can stay anywhere: a log, an error with a cause, the query library, the
   browser's memory of forms, or the boxes that keep it after a failure.
2. Whether any order of failures leaves a hosting key that the user is not told of.
3. What another program on the computer, or a page on another site, can do through the local API now that
   hosting at Backblaze needs no key in the request, and removing files needs no second request.
4. Whether the file can be read by someone else at any moment while it is written, on each system, also when
   the folder was there with wider permissions or is a symbolic link.
5. Whether a program that nntp2 starts can get the kept key from it.
6. Whether a simulation, a test or a development checkout can reach the real sign-in.
7. Whether the kept key can get into a code, and whether `guest stop` can delete a hosting key. `keys` goes by
   the file name prefix, which a hosting key does not have.
8. Whether making a private bucket public again can show something that the user meant to hide.
9. Whether a double press on "Stop" can reach "Remove files".
10. What a guest who fills the bucket costs the one who hosts, and whether the README says so early enough.

## Done when

1. `npm run check` passes.
2. The user, with a real account made for this and thrown away after, does the three steps in the app, and
   counts what they were asked beside them. They note whether the email and the fee were asked for, where the
   form for the card was, how much it was, and what the two values are called.
3. They make a guest, and another computer or a simulated user publishes with the code and is read.
4. They press "Stop" and then "Remove files", and the files are gone at Backblaze.
5. They make a second guest, press "Take the sign-in away", and see whether that code still publishes, and
   whether the key could delete itself.
6. They paste a new master key, and nntp2 finds the same bucket and the second guest.
7. They delete the account with everything in it, and note whether Backblaze first asks for the files, the
   bucket and the keys to be deleted. Its documents say that an account can be deleted "after an account is
   deactivated", and list those for that. If it does, the sentence on the page and the README say so.
8. In an account that they keep, they make a guest's key by hand from the values of `--commands`, and `guest
   code backblaze` gives a code that works.

What differs from this plan is put right then.

## Result

Built on 2027-01-01, all ten steps, against the stand-in for Backblaze in `test/guesthosts.ts`. Nobody has
tried it with a real account, so 2 to 8 under "Done when" are open. `npm run check` was not run as a whole: the
tests of the changed files, lint and types were.

1. `src/guests/kept.ts` has the file, `src/privately.ts` what `src/dotenv.ts` shares with it, and
   `src/guests/backblaze.ts` the bucket and the key. The verbs are in `src/verbs/hosting.ts`, and
   `src/verbs/guest.ts` and `src/verbs/bucket.ts` have the change.
2. The page is in `app/web/BackblazeForm.tsx` and `app/web/BackblazeRow.tsx`, with the state in
   `app/web/useGuests.ts`. `SharePlace.tsx`, `GuestBucketRow.tsx` and `PickBucket.tsx` are for Amazon alone.
3. The tests are in `test/hosting.test.ts`, `test/guest.test.ts`, `test/config.test.ts` and
   `app/web/SharePlace.test.tsx`.

What differs from the plan:

1. The file also holds `address`. `hosting show` asks no host and has to give it, and only Backblaze knows the
   number in its name.
2. "New code" comes after "Remove files" and not before it. The buttons are at the right edge of the row, so the
   last one is where "Stop" was, which is what the plan wanted. It is so at Amazon too, where they are the same
   buttons.
3. A `hosting.dir` that holds the content repository or the code, or is the home directory, is refused too: nntp2
   closes the folder to others and has git ignore all of it. A bad one stops only the verbs that use it.
4. The row at Backblaze has "Ask again" and "Set up again" when Backblaze could not be asked. Without them
   nobody could follow the message that says to set up again.
5. The two buttons for the hosts are there from the start, and take the place of "Set up content hosting for
   guests" as well.
6. An answer to `b2_create_key` that was lost, with no such key in the list, gives a message with the name too:
   Backblaze can take minutes to list one.
7. For `email_not_verified` and `no_payment_history` the message says to set up again "with the same key", and
   not to press "Set up", because the command gives it too.

After a review the same day, which had eleven findings, all were put right:

1. Without a `hosting.dir`, whoever runs with another `me.dir` than the default has the folder `hosting` beside
   it. A worktree that runs as a simulated user would have worked with the real sign-in.
2. nntp2 says that a key is deleted only when Backblaze did it, or when the key is over 15 minutes old and no
   longer in the list. A newer one can be there without being listed or taken.
3. The older key is deleted before the wait for the new one, and not after it. The `note` names every other key called
   `nntp2-hosting-`, and deletes none: another computer can be using one. That one is named each time, too.
4. While a new key is not taken yet, the verbs of `guest` say to wait, and not to set up again.
5. At Backblaze a guest or a public key that went keeps its row with "Removed" until the list is asked for
   again. The next "Remove files" moved up under the pointer before.
6. The README and the app skill say that any account on the computer can use the kept key through the app while it
   runs. Nothing was built against it.
7. An error after a private bucket was made public says that it is public, and the form and the command say
   beforehand that it will be.
8. The encoded form of the master key is taken out of what Backblaze says, and not only the whole header.
9. A cap that is reached is named as one, in place of advice about a key.
10. A folder that holds something else is refused. One that has the file already is not, so that the key can always be
    taken away.
11. "Set up again" opens the form without the error of an earlier try.

The form and the command also say that a guest can fill the bucket, and where to set a daily cap. What the user
takes on shows above the form also for someone with a bucket at Amazon.
