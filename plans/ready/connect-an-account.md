# Connect an account you already have

After: paste-a-secret

## Goal

Someone who already has an account with Amazon S3, Gcore or DigitalOcean can
publish there after one sign-in, with nothing typed into a settings file. The
app makes the bucket, makes it public, tests it and uploads.

## Design

[static-hosting](../done/static-hosting.md) publishes to a bucket whose settings the
user wrote by hand. This plan writes them for the user. Connecting a place when
there is one already is a move, as
[move-between-kinds](../done/move-between-kinds.md) has it.

It waits for [paste-a-secret](paste-a-secret.md), which takes a key or a token
from the user, keeps it in `.env` and has the rules for both. `repository connect`
takes one by the same rules.

What is said of each host was read in its documents in December 2026, and no
account was opened. Step 1 tries each, and the plan follows what it finds.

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
   the one bucket it made. It never changes that for the account.
6. Connecting when there is a place already starts a move to the new one.
   There is never a list of places that people read.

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

1. **Amazon S3.** Before step 4 the app says what "Block public access" is
   and asks. After a yes it turns it off for that bucket and sets the policy.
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

1. Netlify and Firebase: [deploy-hosts](deploy-hosts.md).
2. A web server with SFTP, which has nothing to make:
   [sftp-hosting](../done/sftp-hosting.md).
3. Tokens for git hosts, which [paste-a-secret](paste-a-secret.md) takes.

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
