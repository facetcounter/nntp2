# Flat files on a CDN

## Goal

A user can publish their content as plain files on a CDN or any other static
host, such as Cloudflare R2, S3 or a folder on a web server, with no account
on a git host. People who read them fetch the files over HTTPS, and have
connections of both kinds side by side.

This is about where the data is fetched from: what a connection's `location`
points at. The page that shows it is [browser-reader](../todo/browser-reader.md).

A static host cannot list a directory, so a reader finds the files through the
index, which [index-json](../done/index-json.md) built. With
[where-you-publish](../done/where-you-publish.md), a static host is one more
destination, shown on its card and chosen in its question.

## Design

A content repository is plain files already, and each is signed or named by
its hash. The host is trusted for nothing, as now, so it does not matter
where the files come from.

### The address

1. `location` is `files+https://<address>/`, with the `/` at the end. The
   user's tree is at `https://<address>/<public key>/`.
2. The prefix tells it apart from a git URL, which over HTTPS looks like any
   other web address. A tool from before this shows the connection as one it
   cannot reach.
3. An address has no user name, password, `?` or `#` in it. It is published.
4. The address alone does not say whose it is, so adding a connection needs
   the public key too. The `connection` line has both. Given the address
   alone, "Add connection" asks for the whole line.

### The user's own side

`me/` stays a git repository on the user's computer. It knows what is not
published yet, and keeps the user's history. It needs no git host, and the
app does not speak of it.

1. Its `origin` is the `files+https` address, the public one. `location` is
   then found the same way for both kinds. Where the files are put is in the
   settings, and not in git's `pushurl`.
2. After an upload, `refs/remotes/origin/<branch>` is set to the commit that
   was uploaded. `unpushed` then counts as it does now, with no record kept
   anywhere else.
3. `clone`, `update` and `push` in `src/git.ts` never get a `files+`
   address. Whoever calls them looks at the address first.

### Publishing

A target is where the files are put. It has four functions: list, get, put
and delete. There are two, in `src/targets/`:

1. `s3.ts` speaks the S3 protocol, which R2, S3, Backblaze B2 and many others
   take. It signs its own requests with AWS Signature Version 4, through
   Node's `crypto`, and needs no package.
2. `directory.ts` writes to a directory, for a web server on the same
   computer, or a folder that another program uploads. It is refused if it
   is `me/`, inside it or around it. Nobody should upload `me/` by hand: the
   private key is in it.

The settings of a target are kept with the place: on the remote `origin` in
`me/`, as git settings whose names start with `nntp2-`. They are the kind of
target, then `directory`, or `endpoint`, `region`, `bucket` and `prefix`,
and the name of the sign-in. They are not in `config/`, which is for this
copy of the code, and a move then gives each of two places its own. The
sign-in is called `S3` unless another is named: its key id and secret are
`NNTP2_S3_KEY_ID` and `NNTP2_S3_SECRET` in `.env`, and go in no message.

Some hosts make a file public one at a time, and not by a rule on the bucket.
With `publicRead` set to `acl` under `files`, each file is put with
`x-amz-acl: public-read`. DigitalOcean Spaces needs it.

`publish` checks, writes the index and commits as it does now. Where it would
push, it uploads what is committed, and never what is only on disk:

1. Get the index from the target itself, and not through the CDN, which may
   have an old one. If it is neither the one this computer last published nor
   the one being published now, stop: "Your content was published from
   another computer since. Nothing was uploaded." It would otherwise undo
   that publish without a word.
2. Put the images, items and profile that are new or have another hash.
3. Put the index.
4. List what is under `<public key>/`, and delete what the index does not
   name. Delete nothing outside it. This comes last, so the index never names
   a file that is gone, and it finds what an upload that stopped half way left
   behind.
5. Set the remote ref. If anything failed before this, the next publish does
   it all again, and skips what is there.
6. Get the index through the public address. If it is missing or is another,
   say so as a warning: the address may be wrong, the bucket may not be
   public, or the CDN may need a few minutes.

Images are sent with a long cache time, because a name always has the same
bytes. Everything else has one minute.

### Hosts

A host is somewhere people can read a file at an address that ends in the
file's path. That is all a reader needs, and it sorts the hosts into five
kinds. What is said of each host was read in its documents in December 2026,
and no account was opened to try it. Try one before writing its name in the
README.

1. **Storage that speaks the S3 protocol.** `s3.ts` in this plan covers them.

   | Host | To make it public | Notes |
   |---|---|---|
   | Amazon S3 | A policy on the bucket | "Block public access" has to be off, for the account and the bucket. |
   | Cloudflare R2 | A public address for the bucket | |
   | Backblaze B2 | A public bucket | |
   | Gcore | A public bucket, which its API can set | One API token can make the S3 keys. |
   | Google Cloud Storage | `allUsers` as Storage Object Viewer | S3 mode needs HMAC keys of its own. |
   | DigitalOcean Spaces | `public-read` on each file | A CDN is included. $5 a month, and no free plan. |
   | bunny.net | A pull zone in front of the storage zone | Its S3 mode is in beta. |

2. **Hosts that take a whole site at once**, from a list of hashes: Netlify
   and Firebase Hosting. nntp2 publishes to Firebase Hosting since
   [deploy-hosts](deploy-hosts.md), which also says why not to Netlify.
3. **A web server reached with SFTP**, as most shared hosting is. Not in this
   plan: [sftp-hosting](sftp-hosting.md).
4. **A CDN with no storage**, such as Fastly or Yewsafe. It is no place to
   publish. It can stand in front of one: the user publishes to a bucket and
   gives the CDN's address as the one people read. The two addresses are
   separate already, so there is nothing to build. Fastly has storage too,
   but it cannot be read without a sign-in.
5. **Personal storage**: Dropbox, Google Drive, OneDrive, iCloud. None of them
   serves a file at an address that ends in its path. Dropbox ended its Public
   folder and Google Drive its web hosting. What is left is a link for each
   file, with an address the service makes up, limits on how often it is
   fetched, and often a redirect, which a reader refuses. They are not
   supported.

Making one of these easy for someone who has an account there already is
[connect-an-account](connect-an-account.md).

### Setting up

1. `repository init` takes a `files+https` address. Without the settings for
   a target, it refuses and names the ones that are missing.
2. If the target has nothing in it, it makes an empty `me/` with that
   `origin`. The steps after that, for the key and the profile, do not change.
3. If it has one user's tree, it downloads it into `me/`, checks it and
   commits it, so a user with a backup of their key can carry on from another
   computer. With more than one tree, it refuses, as for a git repository.
4. "Where should your posts be kept?" in the first setup step gets one more
   answer, "A bucket or a web server", which asks for the public address. If
   settings are missing it names them. The README says how to set up a bucket.
   The screen never asks for the secret.

### The card and the test

1. "Where you publish" says the public address under "People read you at".
   "You publish with" is the bucket and its endpoint, or the folder. For a
   bucket it says that the key in `.env` signs in, and never shows the key or
   its id.
2. `repository test` gives the same three checks:
   1. **Anyone can read it.** The index is fetched through the public address.
      Before the first publish there is none, so the file that the second
      check puts there is fetched instead.
   2. **You can publish to it.** A small file, `<public key>/nntp2-test.txt`, is
      put on the target and then deleted, also when a check fails. A bucket
      has no way to ask without writing. If the delete fails, the check says
      so, and the next publish deletes the file.
   3. **Nothing there is newer.** The index on the target is the one that this
      computer last published.

### Pulling

A connection's copy is a plain directory, `connections/<name>/<public key>/`,
so `readTree` reads it as it reads any other. `src/staticcopy.ts` fills it:

1. Fetch the index. If it is the same as the one in the copy, stop.
2. Make a new directory whose name starts with `.incoming-`. For each file in
   the index, take it from the old copy if its hash is right, and fetch it if
   not.
3. A fetched file whose hash is not the one in the index came from an old
   cache. Keep the old copy's file if there is one, and leave it out if not.
   The connection then shows "Some files are not up to date yet. Pull again
   later." The index is saved only when every file matched, so that the next
   pull looks again.
4. If the new profile does not verify, or its `updated` is older than the one
   in the copy, throw the new directory away, keep the old copy and say why. A
   host could otherwise bring back an old profile.
5. Put the new directory in place of the old one, by renaming. One left over
   from a pull that stopped is deleted at the next.
6. The time of the last pull is the time on the copy's directory, set when a
   pull ends well. There is no `.git` to take it from.

When a connection's `location` changes from one kind to the other, the copy
is made again.

### Fetching safely

The address is someone else's, and so is every name in the index.

1. Fetch over HTTPS only. Do not follow a redirect.
2. Refuse an address on the reader's own computer or network: loopback,
   private, link-local and the like, in IPv4 and IPv6. Check the address that
   the connection is made to, in the `lookup` of `https.request`, and check
   a host that is written as an IP address before that. Checking the name
   first and connecting after would let the answer change between the two.
3. Use a name from the index only after `readIndex` has checked it, so that
   it can never lead out of the copy.
4. Limits: 5 MB for a file of any kind, the index too, 1 GB for a whole tree,
   30 seconds for a file with nothing arriving, and 8 files at once for one
   connection. Count bytes as they arrive, and not from what the host says.
5. Send no cookies, and nothing that says who is reading.

### What is different from git

The README says these where it describes the choice:

1. There are no branches. With the `branch` setting, `publish` and
   `repository init` refuse a `files+https` address. Connections of this kind
   still show in an experiment, as they are.
2. Readers get what is there now, without its history. Removing a post
   deletes it from the host. Copies may still remain.
3. Whoever owns the host can see who fetches which file and when. On GitHub
   that is GitHub. On a bucket of your own it is you.
4. The owner may pay for what others fetch.
5. A host can leave files out, or keep serving an old copy, and a reader
   cannot tell. A git host can do the same.

### Left out

1. Moving here from another place, or from here to another, without losing
   readers: [move-between-kinds](move-between-kinds.md).
2. Publishing in two places for any reason but a move. A profile names one
   place that people read.
3. Larger media: [blob-storage](../todo/blob-storage.md). The images of a post
   are files in the tree, so a static host has them already.
4. Signing in to a host for the user:
   [connect-an-account](connect-an-account.md).

## Steps

1. Built: the address in `docs/format.md`, with one function that tells the two
   kinds apart and checks it, in `src/staticaddress.ts`.
2. Built: `src/fetchfile.ts`, with everything under "Fetching safely".
3. Built: `src/staticcopy.ts`, then `connect`, `find`, `move` and the pull in
   `src/connections.ts`, and `connection troubleshoot`.
4. Built: `src/targets/directory.ts`, and publishing to it, in `src/own/upload.ts`.
5. Built: `repository init`, with an empty target and with one that has a tree.
6. Built: `src/targets/s3.ts`, the settings and the secrets. `Status` has the
   right `destination` too. No real bucket was tried.
7. Built: the setup screen, the card, `repository test`, the messages, and
   the README on setting up a bucket. The revamped card had no "You publish
   with" and no test, so they were added for every kind of place. The README
   names no host, since none was tried.

Steps 1 to 3 let people read someone who publishes this way, and can be a
pull request of their own. They should reach people before the rest.

## Tests

1. The address: each rule under "The address", and that a git URL is never
   taken for one or the other way round.
2. Publishing to a directory, then pulling from it with a fetch function that
   reads that directory: a post, an edit, an image and a removal each arrive,
   and a second pull fetches the index alone.
3. Publishing again after a stop at each step ends in the same files.
4. A publish from a second computer that is behind uploads nothing.
5. Pulling: a stale file, an index with a name that leads out, a missing
   file, a profile that is older, and a file that is too large. Each leaves a
   copy that still reads.
6. `src/fetchfile.ts`: each kind of private address is refused, as a name that
   leads to it and as a number, and so is a redirect. A check that needs a
   local server passes the rule for addresses in as an argument. No setting
   turns it off.
7. `s3.ts` signs the examples that AWS publishes as they say, and works
   against a small server in the test. The secret is in no error.
8. `directory.ts` refuses `me/`, and no target ever gets `identity.key`.
9. With a branch set, nothing is uploaded.
10. `repository test`, for a directory: all is well before the first publish
    and after it, it leaves no file behind, and a target that cannot be
    written to fails the second check alone once something is published.

## Docs and skills

1. The [format](../../docs/format.md): `location` in "Connections".
2. README: a section on static hosts, the settings, `.env`, and the file
   list. `.env.example`.
3. The [commands skill](../../.claude/skills/commands/SKILL.md): targets, the
   order of an upload, and that `src/git.ts` never gets such an address.
4. The [connections skill](../../.claude/skills/connections/SKILL.md): a copy
   that is not a clone, and the rules for fetching.
5. The [structure skill](../../.claude/skills/structure/SKILL.md), where it
   lists what uses Node modules.

## Done when

Brian publishes to a real bucket with no account on a git host, Phil adds him
with his `connection` line and sees his posts, and Phil's own are still on
GitHub. After Brian removes a post, its file is gone from the bucket.
`npm run check` passes.

## Result

Built as designed, in the steps above. `src/staticaddress.ts`,
`src/fetchfile.ts`, `src/staticcopy.ts`, `src/targets/`, `src/own/target.ts`,
`src/own/upload.ts`, `src/destination.ts`, the setup step and the card in
`app/web/`, `repository init` and `repository test`, and their tests.

It was tried in December 2026 with a user for each of six hosts: Cloudflare
R2, Amazon S3, Backblaze B2, Gcore, Google Cloud Storage and bunny.net's S3
mode. On each, the user published to a bucket of its own with no account on a
git host. The other five, and Phil from GitHub, added it by address and public
key and read its new post, and Phil's own posts were still read from GitHub.
After it removed the post and published, the bucket no longer had the post's
files, asked through the host's API, and nobody's feed had the post after a
pull. The scripts that did this are outside this repository: they set up the
users from a file of settings and the buckets' keys, which must not be
published. DigitalOcean Spaces, the one host that needs `publicRead`, was not
tried.

What differs from the plan:

1. Google Cloud Storage: `allUsers` as Storage Object Viewer also lets anyone
   list the bucket. Storage Legacy Object Reader lets them read the files
   alone, and was used. The README says so.
2. Google Cloud Storage keeps a public file for as long as its
   `cache-control` says, also when it is asked for with a signature. Reading
   the index from the target could then give one up to a minute old, so that
   a publish from another computer in that minute was not seen. `get` in
   `src/targets/s3.ts` now asks for the file as it is now:
   [old-index-from-cache](../../issues/fixed/old-index-from-cache.md).
3. Readers on Google Cloud Storage can get the old index for up to a minute
   after a publish. `publish` warns of that as it was designed to, and a pull
   a minute later has the new one.
4. An endpoint with a path in it, such as the bucket's name, is taken, and
   every file is put under that path in the bucket. `repository test` then
   finds that nobody can read the files, without saying why:
   [endpoint-with-a-path](../../issues/fixed/endpoint-with-a-path.md).
