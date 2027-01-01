# A place that a friend shares

## Goal

Someone who has a bucket at Amazon S3 or Backblaze B2 gives a person they know a code,
and that person publishes into the bucket with the code and nothing else. Phil has a
bucket and sends Brian a code. Brian pastes it when he sets up, and publishes at once,
with no account anywhere. Phil sees who publishes in his bucket, ends a code, and
removes what someone left there. It is one answer to
[publish-without-setup](../todo/publish-without-setup.md), for those who arrive through
someone they know.

## Design

"Publishing to a static host" in the [README](../../../README.md) says what a bucket is
to nntp2, and "Connecting an account you have" what `repository connect` does. Sign-ins,
and the rules for pasting one, are in [paste-a-secret](../done/paste-a-secret.md) and
[connect-an-account](../done/connect-an-account.md). This plan adds only what follows.

What is said of each host was read in its documents in December 2026, and not tried.
Step 1 tries it.

### What was decided

1. No server takes part. The code is a key of the host that can write in one folder.
2. Amazon S3 and Backblaze B2 are both built, each as a file in `src/guests/`. The user
   decided on 2026-12-31. The other hosts are in
   [shared-place-other-hosts](../todo/shared-place-other-hosts.md).
3. A code is for a folder with a random name, and not for a public key. The user decided
   on 2026-12-31. Phil can then make it before Brian has installed anything, and one
   message is enough. A bucket cannot check a signature, so a code for one key would
   stop nobody from deleting or replacing what is there either.
4. Ending a code and removing the files are two acts. The user decided on 2026-12-31.
   The tool sets no time between them, as it sets none in a move.
5. Whoever has such a bucket can share it. It may be the bucket of their own place:
   their files are in `<their public key>/` and every guest is under `guests/`.
6. The host is the record of who was invited. nntp2 keeps no list, in the private
   memory or anywhere, so nothing can differ from what the host has.
7. The sign-in that makes keys is used for the one command and never kept. Publishing
   needs a key that lasts, and making keys is a larger right than publishing.
8. At Amazon the one who shares pastes no policy. They sign in as they do to look after
   their account, and nntp2 gives each guest a user with a policy for one folder. The
   user decided on 2026-12-31, so that hosting friends asks as little as it can. For
   the length of one command nntp2 then holds a sign-in that may do anything in the
   account. It is never kept, and one from Amazon's tool ends within hours. Whoever
   would not give it can make a sign-in held to guests, from policies in the README.
9. Step 1, trying the two hosts with real accounts, is the user's, by hand, after
   step 5 is built. Nothing waits for it, and what differs at a real host is put
   right then. The user decided on 2026-12-31.
10. The walkthrough gets no scenario, as with
   [connect-an-account](../done/connect-an-account.md): it runs against no host that
   needs an account. The user decided on 2026-12-31.

### The words

1. A **guest** is a person who publishes in a bucket of someone else. The word is for
   the one who shares. It is in no profile, and no reader learns it.
2. A **code** is one line of text that lets its holder publish in one folder. The app
   and the commands call it "a code for a place".
3. To the guest it is "a place that philLapsley shares".

### The folder

Each guest has `guests/<16 random hex characters>/` in the bucket. A publish touches
only `<public key>/` under the prefix of a place, so Brian's files are at
`guests/<random>/<Brian's public key>/`, and his public address is
`files+https://<the bucket's address>/guests/<random>/`. It is a static place like any
other, and whoever reads him needs nothing new. Nothing that reads a static place
assumes one person for each bucket: an address never says whose it is, and the public
key is the folder. So [static-ghosts](../todo/static-ghosts.md) is not changed by this.

### The code

`nntp2-place-1.` and then the base64url, with no padding, of a JSON object:

| Name | Is |
|---|---|
| `address` | the public address, which `filesAt` in `src/staticaddress.ts` must take |
| `endpoint`, `region`, `bucket`, `prefix` | as `repository init` takes them, with `https` only |
| `keyId`, `secret` | the key for the folder |
| `by` | the whole `connection` line of the one who shares, when they have a profile |

`src/placecode.ts` writes and reads it, and runs in a browser. Reading refuses another
number after `nntp2-place-`, a name it does not know, a value of the wrong shape, and
anything over 4,096 characters. It says which, and never repeats a part of the code.

A code is a secret. It is asked for and never taken as an argument, shown once to the
one who shares and then forgotten, and it is in no message, log or result but that one.

### What a guest's key may do

List, read, write and delete under `guests/<random>/` of the one bucket, and nothing
else.

1. **Backblaze B2.** `b2_create_key` with the bucket, `namePrefix` set to the folder,
   and `listFiles`, `readFiles`, `writeFiles` and `deleteFiles`. Its name is
   `nntp2-guest-<random>-<label>`.
2. **Amazon S3.** A user `nntp2-guest-<random>-<label>` under the path
   `/nntp2-guests/<bucket>/<random>/`, which says whose bucket it is for,
   with one policy of its own and one access key. The policy allows `s3:ListBucket` on
   the bucket when `s3:prefix` starts with the
   folder, and `s3:GetObject`, `s3:PutObject` and `s3:DeleteObject` on what is under it.

The label is the sharer's own name for the guest: letters, digits and `-`, at most 32.
They see it in their account at the host. At Amazon the guest can find it out too, with
the number of the account, because a key may always ask whose it is.

### The sign-in of the one who shares

1. **Backblaze B2.** A pasted key id and key that have `writeKeys`, `deleteKeys`,
   `listKeys`, `listBuckets`, `listFiles` and `deleteFiles`. Their master key has them.
2. **Amazon S3.** Any sign-in that may make users, such as the one they look after the
   account with. It needs `iam:CreateUser`, `iam:PutUserPolicy`,
   `iam:CreateAccessKey`, `iam:ListUsers`, `iam:ListAccessKeys`,
   `iam:DeleteAccessKey`, `iam:DeleteUserPolicy` and `iam:DeleteUser`, and
   `s3:ListBucket` and `s3:DeleteObject` on the bucket. When Amazon refuses one of
   them, the message names it. The sign-in comes from one of:
   1. **A profile of Amazon's tool, of any kind.** For the guest verbs, and only for
      them, nntp2 runs `aws configure export-credentials --profile <profile> --format
      process` and takes the key that it prints, with its token, which is sent with each
      request. So a profile that signs in through the browser or as a role works, and so
      does one for a short time: nothing is kept, and a key that ends in an hour is the
      better one. `sign-in find` and "Look on this computer" list the profiles as they
      do, and for a guest verb none is marked as one that cannot be used. Without
      Amazon's tool, or when it says that the profile is signed out, the message says to
      sign in with it or to paste a key. `keyOf` in `src/signins.ts` goes on reading
      only the file, and refusing these, for a place.
   2. **A pasted key id and secret.**

   The README also gives, for whoever wants it, a sign-in that is held to guests: the
   rights above on `user/nntp2-guests/*` only, but for `iam:ListUsers`, which
   Amazon holds to no user. `iam:CreateUser` and `iam:PutUserPolicy` are allowed only
   with a boundary, and the boundary allows the object actions and `s3:ListBucket`
   under `guests/` of that bucket. `--boundary <arn>` then makes each guest with it.
   Without the path and the boundary, such a sign-in could give a user any right.

A pasted one is checked as `sign-in set` checks, and refused when it is the user's own
private key. None is written to `.env`.

### The verbs of the one who shares

In `src/verbs/guest.ts`. Each takes `host`, which is `aws` or `backblaze`, the sign-in,
and the bucket as `bucket` and `region`. Without a bucket it is that of the user's own
place, and it is refused when that place is not a bucket at that host. Each asks the
host who is signed in first, and stops there with a wrong one.

1. `guest create` takes `label`, makes the folder's name and the key, and gives the code
   once, with the folder. It first reads a file of the bucket as anyone would, and
   refuses a bucket that people cannot read. With `folder` it makes a new key for a
   folder that is there, which is how a guest whose code leaked or was ended gets
   another. It refuses one that still has a key, so that a code that leaked is ended
   first. When there is no file to read, it gives the code with a `note` that says so.
2. `guest list` gives, for each folder under `guests/`: the folder, the label and when
   the key was made if it has a key and the host says, which Backblaze does not, and
   the public keys that have files there. With
   `sizes` it lists every file and adds the bytes of each folder. Sizes are asked for,
   because that is a request for each thousand files.
3. `guest stop` takes `folder` and deletes its key: at Amazon the access key, the
   policy and the user. The files stay, and people go on reading them.
4. `guest remove` takes `folder` and `confirm`, and deletes every file under it. It
   refuses a folder that still has a key, and says to stop it first. Without `confirm`
   it gives a `question` with the number of files and the public keys.
   1. With `key`, a public key, it deletes only `<folder>/<public key>/`, and does so
      while the folder has a key too. It is for a code that was passed on: the one who
      shares takes out whoever they did not invite, and the guest stays.
   2. It refuses a `key` that is not a public key, or that has no files in that folder.
   3. When the folder still has a key, the question says that whoever has the code can
      publish there again, and to stop it and make a new one with `guest create` and
      `folder` first.

The commands are `nntp2 guest create <host> <label>`, `guest list <host>`, `guest stop
<host> <folder>` and `guest remove <host> <folder>`, with `--bucket`, `--region`,
`--sign-in`, `--folder`, `--sizes`, `--key`, `--boundary` and `--yes`. They ask for a
pasted sign-in on the
terminal and do not show it. `create`, `stop` and `remove` change something, and `list`
uses the network. All four publish nothing.

### Commands to copy, at Amazon

Someone who would not let nntp2 act in their account with such a sign-in runs the
commands of Amazon's tool themselves. The user asked for this on 2026-12-31. nntp2 then
takes no sign-in of theirs at all.

1. Each of the four verbs takes `commands: true` with the host `aws`, and
   `--commands` on the command line. It then takes no sign-in, calls nobody and changes
   nothing. It gives `commands`: the lines for Amazon's tool that do what the verb would
   have done, one request on each line, and before each a line of comment that says
   what it does. `guest create` makes the folder's name as it always does and gives it
   too. `guest remove` gives its question first, as it always does, though it cannot
   count the files. Pasted lines all run, so what must not happen while a folder has a
   key is inside a condition that asks Amazon first, and `guest stop` goes through every
   user of the folder.
2. The lines are those of `src/guests/aws.ts` itself: one description of each request
   gives both what nntp2 sends and the line to copy, so the two cannot differ.
3. Every value in a line goes through `shellWord` in `src/shell.ts`, for the shell of
   this computer, or for the one that `--shell` names. The label, the bucket and the
   folder come from the user, and the policy is JSON with quotes in it.
4. The lines name no profile. They run with whatever Amazon's tool is signed in as, in
   a terminal here or in CloudShell in Amazon's pages, which needs nothing installed.
5. The last line of `guest create` is `aws iam create-access-key`, which prints a key
   id and a secret. `guest code` makes the code from them: it takes `host`, `folder`,
   the bucket, and the two values, asked for and not shown. It lists the folder with
   that key and reads a file of the bucket as anyone would, and gives the code once,
   or says which of the two failed. It refuses a key that can list more than the
   folder, such as that of the account or one for every guest. The command is `nntp2 guest code <host> <folder>`.
   It uses the network and changes nothing.
6. `guest code` takes `backblaze` too, for a key that was made in Backblaze's pages
   with that bucket and that beginning of a file name. `commands` is refused for
   `backblaze`, and the message says so.

### The verb of the guest

`repository join` in `src/verbs/join.ts` takes `code` and nothing else. The command is
`nntp2 repository join`, which asks for the code and does not show it.

1. Read the code. Refuse it when its secret is the user's own private key.
2. Run `repository test` with the key and the settings in the code, before any of it is
   kept. Nothing is kept of a code that fails.
3. Keep the key as the sign-in `SHARED`, or `SHARED2` and so on, by the rules of
   `sign-in set`. Then write the settings and set up as `repository init` does, or start a move when there
   is a place. It holds the lock of `me.connecting` in the same way, and writes nothing
   in that file: it makes no bucket, and the code has all that a second try needs.
4. Keep `by` as `nntp2-shared-by` on the remote, with the other settings of the place.
5. Give `by` in the result. The app then offers to follow that person with the form it
   has. Nothing is fetched from their address before the user says so.

It refuses with the `branch` setting on, as `repository connect` does.

### What the guest is told

1. "Where you publish" on the profile page, and `identity show`, say "A place that
   philLapsley shares. They pay for it, can see who fetches your files, and can remove
   them." Without `by` it says "someone" for the name.
2. When the host refuses the key at a publish or a test, the message is: "philLapsley's
   place no longer takes your code. Ask them for a new one, or move to a place of your
   own." A new code for the same folder is pasted with `repository join`, which sees
   that the address is the one it has and changes only the sign-in.
3. The guest leaves by moving, as the
   [moving skill](../../../.claude/skills/moving/SKILL.md) says. A move sends the
   profile with the new address to the old place, so it must happen while the code
   still works. The README tells the one who shares to say so first, to stop the code
   after the guest has moved, and to remove the files when they choose.

### What the one who shares takes on

The README says this where it says how to share, and the app before the first code:

1. The cost of what is stored and fetched. A bucket cannot hold one folder to a size,
   so a guest can fill it. `guest list --sizes` shows how much each one keeps.
2. Being the host of these people: seeing who fetches what, and being able to remove it.
3. What is published there is public in their account, under their name with the host.
4. A code can be passed on. Whoever has it can publish in that folder under a key of
   their own, and can delete or replace the files of the guest. They cannot sign as the
   guest, and a reader refuses a file that the guest did not sign. `guest list` shows
   each public key in a folder, and `guest remove` with `key` takes one of them out.

### In the app

1. "I have a code from someone" is an answer to "Where should your posts be kept?" in
   setup and in a move. It shows one field for the code, of the kind that hides what is
   typed, and then the steps as `ConnectPlace` shows them.
   1. In "Where you publish" on the profile page, a place that is shared, which is one
      whose `destination` has `sharedBy`, offers a field for a new code in place of
      "Change the key". A guest has no key id and secret to give. The field hides what
      is typed and is empty afterwards.
   2. It sends the code to `repository join`. With `renewed` in the result only the
      sign-in changed, so nothing is published after it. A code for another address
      would start a move, so the page then asks first, as for any move.
      `readPlaceCode` in `src/placecode.ts` gives the address and runs in a browser.
   3. While the user moves away from a shared place, a new code for the old place goes in
      here too. `destination` is then the new place, so offer the field during a move also
      when that is not shared.
2. "Share your place" is in "Where you publish" on the profile page, in `Place.tsx`,
   when the user's own place is a bucket at one of the two hosts. It shows what the one
   who shares takes on, the form for the sign-in, a label, and then the code with a
   button that copies it. Under it is the list of guests, with "Stop" and "Remove
   files", and "Remove files" beside each public key in a folder that has more than
   one. The sign-in is held in the page until it is closed, and sent with each request.
   At Amazon, "Show me the commands instead" is beside the form for the sign-in. It
   shows the lines with a button that copies them, and for a new guest the two fields
   of `guest code` under them.

### Left out

1. A function in front of the bucket that checks an invitation and holds each guest to
   a size: [shared-place-limits](../todo/shared-place-limits.md).
2. The hosts where a key is for a whole bucket:
   [shared-place-other-hosts](../todo/shared-place-other-hosts.md).
3. Sharing a bucket that is not the user's own place from the app. The commands do it.

## Steps

1. Try the two hosts by hand with real accounts, as "What was decided" says: make a key as above,
   and with it list, put, read and delete under the folder and fail to do each outside
   it. At Backblaze, find whether a key with `namePrefix` works through the S3 address
   that `src/targets/s3.ts` uses, and whether listing needs `listBuckets` too. At Amazon,
   find whether reading a file that is not there gives 403 with the key of a guest, which
   `src/targets/shared.ts` allows for. Also find what `aws configure export-credentials` prints for a profile that signs in
   through the browser, signed in and signed out, and run the lines to copy in each
   shell. Windows PowerShell is known to take the quotes off JSON that it hands to a
   program: if the policy does not arrive whole there, the lines for that shell say to
   use CloudShell. Then try these at Amazon:
   1. Put a file with the character U+0001 in its name in a guest's folder, and run
      `guest remove`. nntp2 deletes such a file by its address, because XML cannot hold
      the name. Find whether the list gives the name as it is, and whether the file goes.
   2. Make a guest with the sign-in held to guests, to see that Amazon takes the boundary
      as a condition on `iam:PutUserPolicy`.

   At Backblaze, find what the answer to a sign-in says of a key under `allowed`, which
   `guest code` goes by, and which rights a key made in their pages has.

   Change this plan where a host differs.
2. `src/placecode.ts`, with its tests.
3. `sender` in `src/targets/s3.ts` sends a session token when the key has one, and a
   function there lists the files under a start with their sizes. `src/signins.ts`
   gets the key of a profile from Amazon's tool, for the guest verbs only. It gives the
   name of the profile as one argument and never through a shell, reads only what the
   tool prints, and puts none of that in a message.
4. `src/guests/host.ts` has what a host gives: who is signed in, make a key, list,
   stop, and the public address of a folder. `backblaze.ts` and `aws.ts` give it, with
   the request signing that is there and no package. Stand-ins for both go in
   `test/guesthosts.ts`.
5. The four `guest` verbs and `guest code`, their commands and routes, and `commands`
   for each of the four.
6. `repository join`, the setting `nntp2-shared-by`, and the two messages to the guest.
7. The two parts of the app.
8. The README, the skills and `site/verbs.ts`.
9. Find out whether a publish puts back a file that was replaced or deleted at the host
   while the index stayed. If it does not, write an issue: it is true of every bucket.

## Tests

1. A code that was written is read back the same. Each kind of wrong code is refused
   with a message that has no part of it.
2. Against each stand-in, `guest create` asks for a key with exactly the rights above
   and no other, and for no key when the sign-in is wrong or the bucket cannot be read.
3. `guest list` shows a folder with a key, one whose key was stopped, and the public
   keys in each. `guest remove` refuses a folder with a key, asks without `confirm`,
   and deletes only under that folder. With `key` it deletes the files of that public
   key and leaves the other's, also in a folder with a key, and refuses a public key
   that has no files there.
4. Brian joins with a code against a stand-in bucket, publishes, and Phil reads him at
   the address in the code. The key is in `.env` as `SHARED`, and the code is in no
   file, result or log.
5. `repository join` with a place already starts a move, and with a new code for the
   same address changes only the sign-in.
6. A publish that the host refuses gives the message that names who shares.
7. With a stand-in for Amazon's tool, `guest create` takes a profile that signs in
   through the browser and sends its token, and `repository connect` still refuses that
   profile. Without the tool, and with a profile that is signed out, the message says
   what to do. `guest create` asks Amazon for no boundary, and with `--boundary` for
   that one.
8. The sign-in of the one who shares is in no file after any of the four verbs.
   With `commands`, no request leaves this computer and none is asked for. The lines
   name the same requests, in the same order and with the same policy, as the stand-in
   for Amazon gets without it. A label, a bucket and a policy with quotes and spaces
   come back whole from each shell that `shellWord` knows. `guest code` gives a code
   that `repository join` takes, and none for a key that cannot list the folder.
9. The components: the field for the code hides it, the code is shown once, and
   "Remove files" asks first. A shared place offers a field for a new code and no
   "Change the key", also for the old place during a move, and publishes nothing when
   the result has `renewed`.

## Docs and skills

1. README: "Sharing your place" and "Publishing with a code from someone" under
   "Publishing to a static host", the commands, and a pointer in "Getting started".
2. The [verbs skill](../../../.claude/skills/verbs/SKILL.md): `guest`, and that a code
   is asked for and never an argument.
3. The [moving skill](../../../.claude/skills/moving/SKILL.md): leaving a shared place
   needs the code to work.
4. The [structure skill](../../../.claude/skills/structure/SKILL.md): the host is the
   record of guests, and `nntp2-shared-by`.
5. `.env.example`: the lines of `SHARED`.

## Done when

Phil runs `nntp2 guest create backblaze brian` and, with an Amazon bucket, `nntp2 guest
create aws brian`, each against a real account. Brian, on a computer with no account at
either host, runs `nntp2 repository join` with each code, publishes, and is read. Phil
stops one and Brian's next publish says whose place refused him. The lines that `nntp2
guest create aws brian --commands` prints, pasted into CloudShell, and then `nntp2 guest
code aws <folder>`, give a code that Brian publishes with too. `npm run check` passes.

## Result

Built in January 2027 and the days before, in four parts: the code and `repository
join`, the verbs of `guest`, a code in the app, and sharing in the app. All of it ran
against stand-ins for the hosts.

**Step 1 is not done.** Nobody has tried Amazon S3 or Backblaze B2 with a real account.
It is the user's to do by hand, as 9 under "What was decided" says, and so is what "Done when"
asks of a real account. What differs at a real host is put right then.

What was built, and where:

1. `src/placecode.ts` writes and reads a code. `src/verbs/join.ts` is `repository join`,
   and `src/targets/shared.ts` has the message when the host refuses the key.
2. `src/guests/` has `aws.ts` and `backblaze.ts`, what they share in `host.ts`, and in
   `hosts.ts` what the page needs too. `src/verbs/guest.ts` has the five verbs.
   `keyFromTool` in `src/signins.ts` asks Amazon's tool for a key.
3. `app/web/CodePlace.tsx`, `useCode.ts` and `FollowSharer.tsx` are for the guest.
4. `app/web/SharePlace.tsx` is for the one who shares, with `GuestList.tsx`,
   `GuestLines.tsx` for the commands to copy, `ShownCode.tsx`, `LabelBox.tsx` and
   `useGuests.ts`. `shareableAt` in `Destination` says whether a place can be shared, and
   `src/destination.ts` works it out.
5. The tests are `test/placecode.test.ts`, `test/join.test.ts`, `test/guest.test.ts`, with
   the stand-ins in `test/guesthosts.ts`, `app/web/CodePlace.test.tsx` and
   `app/web/SharePlace.test.tsx`.
6. Step 9 found that a publish puts back a file that was deleted at the host, and not one
   that was replaced: [replaced-file-stays](../../issues/open/replaced-file-stays.md).

What differs from the plan, or is more than it says:

1. Backblaze does not say when a key was made, so the list has no time for it.
2. `guest code` refuses a key that reaches the whole bucket or every guest. Someone who
   pastes the key of their own account would otherwise send it to their guest.
3. During a move, the field for a new code is offered only when the old place is a static
   one. It is also offered to someone who moves away from a bucket of their own, because
   the page is not told whether the old place was a shared one.
4. In the app, a folder whose code has ended has "New code" too. A guest whose code ended
   is told to ask for a new one, and the one who shares may use only the app.
5. In the app, "Remove files" for a whole folder shows only once its code has ended. The
   verb refuses it before that.
6. "Show me the commands instead" has all four verbs, with boxes for the folder and the
   public key, because there is no list to press a button in. On Windows it asks whether
   the lines are for PowerShell or for CloudShell.
7. The app has no box for `--boundary`, and no `guest code` for a key made in Backblaze's
   pages. The commands do both.
