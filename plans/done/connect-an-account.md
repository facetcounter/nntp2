# Connect an account you already have

## Goal

Someone who already has an account with Amazon S3, Gcore or DigitalOcean can
publish there after one sign-in, with nothing typed into a settings file. The
app makes the bucket, makes it public, tests it and uploads.

## Design

[static-hosting](../done/static-hosting.md) publishes to a bucket whose settings the
user wrote by hand. This plan writes them for the user. Connecting a place when
there is one already is a move, as
[move-between-kinds](../done/move-between-kinds.md) has it.

It waits for [paste-a-secret](../done/paste-a-secret.md), which takes a key or a token
from the user, keeps it in `.env` and has the rules for both. `repository connect`
takes one by the same rules.

What is said of each host was read in its documents in December 2026, and no
account was opened. Each is tried with a real account after the merge, in
[try-connecting-hosts](../todo/try-connecting-hosts.md).

### What was decided

1. The app makes no account. Signing up, and whatever the host asks to
   verify, is the user's.
2. It looks on this computer first for a sign-in that the host's own tool
   left, and reads nothing until the user says yes.
3. Otherwise the user pastes what the host gives, from a page that the app
   links to.
4. A sign-in belongs to a place and not to a host, so two accounts with one
   host work.
5. On Amazon S3 the app asks, and then turns off "Block public access" for
   the one bucket it made. It never changes that for the account. Decided on
   2026-12-25:
   1. It asks after the sign-in works and before the bucket is made, so that a
      no leaves nothing at Amazon.
   2. Only the two settings of it that are about policies are turned off. nntp2
      uses no access lists, so the other two stay on.
   3. With no terminal, `--make-public` is the yes. `--yes` is only for a move.
6. Connecting when there is a place already starts a move to the new one.
   There is never a list of places that people read.
7. This merges before a real account is tried at any of the hosts. Decided on
   2026-12-25.

### A sign-in

`src/signins.ts`. A sign-in has a name, in capitals, digits and `_`, and a
place names the one it uses in its settings. There are two kinds:

1. **Kept here.** The lines `NNTP2_<NAME>_KEY_ID` and `NNTP2_<NAME>_SECRET` in
   `.env`, which `sign-in set` writes. The one that static-hosting has is the
   sign-in called `S3`.
2. **Found, and left where it is.** `aws-profile:<profile>` is read from
   `~/.aws/credentials` each time it is used, and is copied nowhere. Only a
   profile with a key id and a secret in that file works. One that signs in
   another way is listed as one that cannot be used, with the reason.

Looking lists the names of the profiles and reads no secret. It happens only
when the user presses "Look on this computer".

### What connecting does

`repository connect <host>`, and the same in the app, for one host:

1. Take the sign-in, found or pasted, and ask the host who it is. A wrong
   one stops here, and a pasted one is kept only after this.
2. Ask for the one thing that cannot be guessed: the region.
3. Make a bucket called `nntp2-<handle>-<8 random hex characters>`, and
   write the place's settings at once. If a later step fails, connecting
   again finds the bucket and goes on from there, and makes no second one.
4. Make it readable by anyone, in the way of that host.
5. Run `repository test`. If people cannot read it, say what the host
   answered and what to change.
6. With no place yet, go on as `repository init` does with that address.
   With one, start `repository move` to it.

It refuses with the `branch` setting on. It deletes nothing, ever: a bucket
that is not wanted is the user's to remove, and the message names it.

### The hosts

| Host | Signs in with | Made public by |
|---|---|---|
| Amazon S3 | A profile found on this computer, or a pasted key id and secret | A policy on the bucket that lets anyone get a file |
| Gcore | One pasted API token, which makes the S3 keys | Its API, on the bucket |
| DigitalOcean Spaces | A pasted Spaces key id and secret | `public-read` on each file |

1. **Amazon S3.** Before step 3 the app says what "Block public access" is
   and asks. After a yes it makes the bucket, turns off the two
   settings about policies for it, and sets the policy.
   When the account blocks it too, the policy is refused: the app says where
   in the account that is, and changes nothing there.
2. **Gcore.** The token is used to make the storage, the bucket and a pair
   of S3 keys, which are kept as the sign-in. The token itself is then not
   needed, and is not kept.
3. **DigitalOcean.** The address is the bucket's own. Its CDN is turned on
   in DigitalOcean's pages, and using the CDN's address afterwards is a move.

Each host is a file in `src/connect/`, with three functions: who is signed
in, make the bucket, make it public. They use the request signing of
`src/targets/s3.ts`, and no package.

### The screen

1. "Where should your posts be kept?" gets an answer for each host, by name.
2. Choosing one shows, in order: "Look on this computer" where the host has
   something to find, the link to the page that makes a key and what to
   allow there, the form of paste-a-secret, and the region.
3. While it works, each of the six steps shows as it is done, in the list
   that the test uses.

### Left out

1. Firebase Hosting: [deploy-hosts](../done/deploy-hosts.md).
2. A web server with SFTP, which has nothing to make:
   [sftp-hosting](../done/sftp-hosting.md).
3. Tokens for git hosts, which [paste-a-secret](../done/paste-a-secret.md) takes.

## Steps

1. Try each host by hand with a real account: each request this plan names,
   and what a refusal looks like. Write what differs into this plan.
2. `src/signins.ts`, and the sign-in of a place in static-hosting's settings.
3. `src/connect/aws.ts`, with finding profiles.
4. `repository connect`, with its six steps, to a first place and as a move.
5. `src/connect/gcore.ts` and `src/connect/digitalocean.ts`.
6. The screen and the README.

## Tests

1. A sign-in: each kind is read, a missing line is named, and an
   `aws-profile` of a kind that cannot be used says why.
2. Looking gives names and reads no secret.
3. A pasted key or token is in no answer of any route, no message and no error,
   also when the host refuses it. Gcore's token is not in `.env` afterwards.
4. Each host, against a small server in the test: the bucket is made and
   made public, a refusal at each step says what to do, and a second run
   after a stop makes no second bucket.
5. On Amazon S3 nothing is turned off before the user says yes, and nothing
   is ever asked of the account's own switch.
6. With a place already, connecting starts a move, and with the `branch`
   setting it is refused.
7. The screen shows only hosts that work, and the box is empty afterwards.

## Docs and skills

1. README: "Getting started", a section for each host on what to allow the
   key, and `.env.example`.
2. The [app skill](../../.claude/skills/app/SKILL.md): `repository connect`
   takes a key or a token too, by the rules of `sign-in set`.

## Done when

1. Brian, who has an Amazon account and its command-line tool, presses
   "Amazon S3", "Look on this computer" and his profile, says yes once, and
   publishes. Phil reads him.
2. Phil, who publishes on GitHub, connects Gcore with one token, and is in a
   move to it.
3. `npm run check` passes.

## Result

Steps 2 to 6 are built, with the tests and the documents. Step 1 was left for
after the merge, as the user decided: the stub is
[try-connecting-hosts](../todo/try-connecting-hosts.md).

1. `src/signins.ts` finds the key of a place, and lists the profiles of Amazon's
   tool. `src/own/target.ts`, `src/targets/target.ts` and `src/destination.ts`
   know `aws-profile:<profile>`.
2. `src/connect/` has `aws.ts`, `gcore.ts` and `digitalocean.ts`, what they share
   in `host.ts`, the words about each in `hosts.ts`, and the unfinished ones in
   `tries.ts`. `src/targets/s3.ts` gives `sender` for their requests.
3. `src/verbs/connect.ts` is `repository connect`, and `src/verbs/signin.ts` has
   `sign-in find`. `GET /api/repository/connecting` gives the steps so far.
4. `app/web/ConnectPlace.tsx` is the form, in setup and in a move.
5. The tests are `test/connect.test.ts`, with stand-ins for the hosts in
   `test/connecthosts.ts`, and `app/web/ConnectPlace.test.tsx`.

What differs from the plan, or is more than it says:

1. The settings of a place are written at once to `me.connecting`, beside `me/`,
   and go into `me/` in step 6. Before the first place there is no `me/`, and a
   move changes nothing there until the new place can be read. The name of the
   bucket is written before the bucket is made, so a stop in between loses none.
2. Gcore's token is needed again when connecting stopped, since it is not kept.
   The key that the first try made is used again.
3. A pasted key is kept under the host's name, `AWS`, `GCORE` or
   `DIGITALOCEAN`, and as `AWS2` and so on when that name has another key. The
   app offers those that it has.
4. A profile with `aws_session_token` cannot be used, because it ends after some
   hours.
5. One connection runs at a time for a user, in the app or a command, with a lock
   in `me.connecting.lock`. A second one is refused and does not wait.
6. There is no scenario in the walkthrough: it runs against no host that needs an
   account.

What nobody has tried against a real host:

1. **Amazon, who is signed in:** `POST https://sts.<region>.amazonaws.com/` with
   `GetCallerIdentity`, signed for `sts` with the header
   `x-amz-content-sha256`.
2. **Amazon, the bucket:** `PUT /<bucket>` at `s3.<region>.amazonaws.com`, with
   `LocationConstraint` but in `us-east-1`, where the body is empty. A second one
   gives `BucketAlreadyOwnedByYou`, or 200 in `us-east-1`.
3. **Amazon, public:** `PUT ?publicAccessBlock` and `PUT ?policy`, with
   `Content-MD5`. A policy that is refused gives `AccessDenied`, also for some
   seconds after the switch is off, for which it tries again for 30 seconds.
4. **Amazon, the key:** that the policy in the README allows all of it.
5. **DigitalOcean:** `GET /` at `<region>.digitaloceanspaces.com` lists the
   buckets and names the owner, `PUT /<bucket>` with no body makes one, the
   region is the one in the signature, and the two codes for a name that is taken
   are those of Amazon. `public-read` on a file is enough to read it.
6. **Gcore:** all of its API, which was read in the code that Gcore publishes for
   Python, version 4 of the storage API. `Authorization: APIKey <token>` with
   `GET /iam/clients/me`, then under `/storage/v4/object_storages`: a list by
   `name`, `POST` with `name` and `location_name`, `access_keys` in its answer,
   `provisioning_status` until it is `active`, `POST <id>/access_keys`,
   `<id>/buckets`, and `PATCH <id>/buckets/<name>` with `policy.is_public`.
7. **Gcore, assumed:** `address` is a host name with no `https://`, people read at
   `https://<bucket>.<address>/`, the location is the region in the signature,
   a storage and a bucket can have the same name, 40 characters and more are
   allowed in it, a storage is ready within 30 seconds, and a token that may only
   change storage may ask who it is.
8. **The links** to the page of each host that makes a key or a token, and the
   regions that the form suggests.
9. `Done when` 1 and 2, which need real accounts. The tests do both with
   stand-ins, and in Chrome the forms were looked at and not sent.
