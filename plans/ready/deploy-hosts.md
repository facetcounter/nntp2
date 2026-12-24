# Publish to Netlify and Firebase Hosting

After: paste-a-secret

## Goal

A user can publish their content to Netlify or to Firebase Hosting, which
both have a plan with no cost, and connect either with one sign-in. People
read them at the address the host gives the site.

## Design

Both hosts take a whole site at once. They are sent a hash for every file,
ask for the files they lack, and then show the new site in one step. That is
not the list, get, put and delete of [static-hosting](../done/static-hosting.md), so
it is a second kind of upload. That plan has the address, pulling and the test.

It waits for [paste-a-secret](paste-a-secret.md), which takes a token from the
user and keeps it. It does not need
[connect-an-account](connect-an-account.md): that one is about buckets, and what
it takes to make a place here is a request or two for each host.

What is said of each host was read in its documents in December 2026, and no
account was opened. Step 1 tries each, and the plan follows what it finds.

### The upload

`src/deploys/` has a file for each host, each with four functions: what the
site shows now, start a version from a list of paths and hashes, send one
file, and make the version the one people get.

`publish` checks, writes the index and commits as it does now. Then, for a
place of this kind:

1. Get the index at the address people read. If it is neither the one this
   computer last published nor the one being published, stop, as for a
   bucket: it was published from another computer.
2. List every file of the committed tree, under `<public key>/`, with the
   hash that the host wants. Nothing that is only on disk is listed.
3. Start a version with the list. The host answers with the files it lacks.
4. Send those. A file that is the same as one in an older version is not
   sent again.
5. Make the version the one people get. Until then they get the old one, so
   the index never names a file that is not there.
6. Set the remote ref, then get the index at the address people read and
   check it is the new one.

There is no deleting of single files: a version without a file does not
serve it.

### Older versions

Both hosts keep older versions, and may give each an address of its own. A
post that the user removed is then still there.

1. After a publish, every version but the new one is deleted, where the host
   allows it.
2. Where it does not, or a delete fails, the publish succeeds with a
   warning: "Older copies of your site are still at the host. Removed posts
   may be read there." It names the page that deletes them.
3. The README says this where it describes the choice.

### Netlify

1. It signs in with a personal access token, `NNTP2_<NAME>_TOKEN`, which
   `sign-in set` takes as a third kind. The name is `NETLIFY` unless
   `--sign-in` gives another. `GITHUB` is refused: that line is GitHub's.
2. The list is each path with the SHA-1 of the file.
3. Connecting is `repository init --netlify`, or `repository move --netlify`
   for someone who has a place already. It takes no address. It makes a site with
   `POST /api/v1/sites`, keeps its id in the place's settings at once, and goes
   on with the address Netlify gives the site. A second run after a stop finds
   that id and makes no second site.
4. Anything of Netlify's that would change a file, such as making an image
   smaller, has to be off for the site. Connecting checks it, and
   `repository test` fetches one image and compares its hash.

### Firebase Hosting

1. It signs in with the key file of a service account, which the user makes
   in Google's pages. `NNTP2_<NAME>_KEY_FILE` has its path, which
   `sign-in set` writes, and the file stays where it is. The app signs a request
   for a short-lived token with the key in it, with Node's `crypto`, and needs
   no package.
2. The list is each path with the SHA-256 of the file after gzip. The file
   is sent as gzip. The gzip has to give the same bytes each time, so it is
   made with no time and no name in it.
3. A version is made, filled with `populateFiles`, finished, and released.
4. Connecting is `--firebase` in the same two commands. It uses the
   default site of the project that the key file names, and makes nothing. A
   project with no site is refused, with the page that makes one.

### Setting up, the card and the test

1. "Where should your posts be kept?" gets "Netlify" and "Firebase Hosting",
   and Netlify's token goes in the form of paste-a-secret. Firebase asks for
   the path of the key file, which is typed or pasted: a page in a browser is
   not told the path of a file that is chosen in it. The app reads the file to
   check that it is a key file, and says so without showing any of it.
2. "You publish with" on the card names the host and the site.
3. `repository test` gives the three checks. "You can publish to it" starts
   a version and drops it, which sends nothing and changes nothing people
   get.
4. A move to and from either works with no more code, as
   [move-between-kinds](../done/move-between-kinds.md) says.

### Left out

1. Any other host of this kind, until someone asks.
2. A name of the user's own for the site.
3. What a host can run: functions, forms, redirects.

## Steps

1. Try each host by hand with a real account: a publish, an edit, a removal,
   deleting an older version, and the limits of the plan with no cost. Write
   what differs into this plan and the limits into the README.
2. The upload in `publish`, against a host that is a folder in the test.
3. `src/deploys/netlify.ts`, then connecting Netlify.
4. The token from a key file, then `src/deploys/firebase.ts` and connecting.
5. Older versions.
6. The screen, the card, the test and the README.

## Tests

Against a small server in the test that keeps versions:

1. A publish, an edit, an image and a removal each arrive, and a second
   publish sends only what changed.
2. People get the old site until the version is whole, and a publish that
   stops half way leaves it.
3. A publish from a second computer that is behind sends nothing.
4. After a removal no version at the host has the file, and when deleting is
   refused the warning is given.
5. Firebase: the hash is that of the gzip, the gzip is the same each time,
   and the key file's contents are in no request but the one that signs.
6. The token and the key are in no message and no error.
7. `repository test` leaves no version behind, and fails when a fetched
   image has another hash.
8. Connecting Netlify makes one site, and a second run makes no second one.

## Docs and skills

1. README: a section for each host, with its limits, what older versions
   mean for a removal, and `.env.example`.
2. The [commands skill](../../.claude/skills/commands/SKILL.md): the two
   kinds of upload, and the order of each.
3. `static-hosting`, "Hosts": the two are no longer "not in this plan".

## Done when

Brian publishes to Netlify with one token and no other account, Phil reads
him, and after Brian removes a post no version at Netlify has it. Phil
publishes to Firebase Hosting with a key file, and Brian reads him.
`npm run check` passes.
