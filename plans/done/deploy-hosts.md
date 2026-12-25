# Publish to Firebase Hosting

## Goal

A user can publish their content to Firebase Hosting, which has a plan with no
cost, and connect it with one sign-in. People read them at the address it gives
the site. Netlify was in this plan too, and was built and dropped: "Left out"
says why.

## Design

Firebase Hosting takes a whole site at once. It is sent a hash for every file,
asks for the files it lacks, and then shows the new site in one step. That is
not the list, get, put and delete of [static-hosting](static-hosting.md), so
it is a second kind of upload. That plan has the address, pulling and the test.

It waits for [paste-a-secret](paste-a-secret.md), which takes a sign-in from the
user and keeps it. It does not need
[connect-an-account](../ready/connect-an-account.md): that one is about buckets, and here
the user makes the place.

What is said of the host was read in its documents in December 2026, and no
account was opened. Step 1 tries it, and the plan follows what it finds.

### The upload

`src/deploys/` has a file for the host, with four functions: what the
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

The host keeps older versions, and may give each an address of its own. A
post that the user removed is then still there.

1. After a publish, every version but the new one is deleted, where the host
   allows it.
2. Where it does not, or a delete fails, the publish succeeds with a
   warning: "Older copies of your site are still at the host. Removed posts
   may be read there." It names the page that deletes them.
3. The README says this where it describes the choice.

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
4. Connecting is `repository init --firebase`, or `repository move --firebase` for
   someone who has a place already. It uses the
   default site of the project that the key file names, and makes nothing. A
   project with no site is refused, with the page that makes one.

### Setting up, the card and the test

1. "Where should your posts be kept?" gets "Firebase Hosting". It asks for the
   path of the key file, which is typed or pasted: a page in a browser is
   not told the path of a file that is chosen in it. The app reads the file to
   check that it is a key file, and says so without showing any of it.
2. "You publish with" on the card names the host and the site.
3. `repository test` gives the three checks. "You can publish to it" starts
   a version and drops it, which sends nothing and changes nothing people
   get.
4. A move to and from it works with no more code, as
   [move-between-kinds](move-between-kinds.md) says.

### Left out

1. **Netlify**, because what it costs grows with each publish. It was built, and
   the user dropped it on 2026-12-24, before it was ever published. Its
   [pricing page](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/),
   read that day and last updated on 2026-12-22, says this:

   | Plan | For a month | Credits | Production deploys, at 15 credits each |
   |---|---|---|---|
   | Free | $0 | 300, a hard limit with no way to add more | 20 at most |
   | Personal | $9 | 1,000 | about 66 |
   | Pro | $20 | 3,000 | 200 |

   A deploy costs 15 on every plan. Reading draws on the same credits, 20 for
   each GB and 2 for 10,000 requests, so there are fewer deploys than that.
   Someone who publishes at once, with a few posts, replies and votes in a day,
   would use up Free in days. The pages do not say whether a deploy through the API with no build is
   charged, nor what happens to the sites of a Free account at the limit. Look
   at both, and at the prices, before anyone adds it again.
2. Any other host of this kind, until someone asks. Look first for what it
   charges for each deploy.
3. A name of the user's own for the site.
4. What a host can run: functions, forms, redirects.

## Steps

1. Try the host by hand with a real account: a publish, an edit, a removal,
   deleting an older version, and the limits of the plan with no cost. Write
   what differs into this plan and the limits into the README.
2. The upload in `publish`, against a host that is a folder in the test.
3. The token from a key file, then `src/deploys/firebase.ts` and connecting.
4. Older versions.
5. The screen, the card, the test and the README.

## Tests

Against a small server in the test that keeps versions:

1. A publish, an edit, an image and a removal each arrive, and a second
   publish sends only what changed.
2. People get the old site until the version is whole, and a publish that
   stops half way leaves it.
3. A publish from a second computer that is behind sends nothing.
4. After a removal no version at the host has the file, and when deleting is
   refused the warning is given.
5. The hash is that of the gzip, the gzip is the same each time,
   and the key file's contents are in no request but the one that signs.
6. The short-lived token and the key are in no message and no error.
7. `repository test` leaves no version behind, and fails when a fetched
   image has another hash.

## Docs and skills

1. README: a section for the host, with its limits, what older versions
   mean for a removal, and `.env.example`.
2. The [commands skill](../../.claude/skills/commands/SKILL.md): the two
   kinds of upload, and the order of each.
3. `static-hosting`, "Hosts": Firebase Hosting is no longer "not in this plan", and
   why Netlify is not there.

## Done when

Phil publishes to Firebase Hosting with a key file and no other account, Brian
reads him, and after Phil removes a post no version at the host has it.
`npm run check` passes.

## Result

Steps 2 to 5 are built, with the tests and the documents. Step 1 was skipped: the
user decided to try the real host afterwards. Nobody has sent any of these
requests to it, and the README says so. Netlify was built too, and taken out
again: see "Left out".

1. `src/deploys/` has `host.ts`, with what a host does and how it is asked,
   `firebase.ts`, and `googlekey.ts`, which reads a key file and gets a token with
   it.
2. `src/own/site.ts` replaces a site and deletes the older versions.
   `src/own/newsite.ts` finds the site. `upload` in `src/own/upload.ts` checks the
   index and notes what was sent, for both kinds of upload.
3. `sign-in set` takes the path of a key file. `repository init` and `repository
   move` take `--firebase`.
4. `app/web/SitePlace.tsx` has the answer, and `app/web/SignIn.tsx` the form.
5. The tests are in `test/firebase.test.ts`, with a stand-in for the host in
   `test/sitehosts.ts`, and more in `test/signin.test.ts` and
   `app/web/SitePlace.test.tsx`.

What differs from the plan, or is more than it says:

1. A site that shows a file outside `<public key>/` is refused, when connecting
   and at each publish. The default site of a project can be someone's website,
   and a publish would take it away. So is one that shows nothing of nntp2's and
   has a version that nntp2 did not make. Each version that nntp2 starts has a
   mark, and a publish deletes no other.
2. The older versions are deleted before the remote ref is set, and not after. A
   publish that is stopped in between is then done again, with the deletes. When
   the host refuses one, git's settings keep that, and a publish with nothing new
   tries again.
3. What people get is asked again before the new version is shown and before each
   delete, because another computer can publish at the same time.
4. `--firebase` can take an address. It is compared with the one of the project,
   so that a second computer with the wrong key file is told.
5. The gzip makes nothing smaller. Every file is packed for each publish, to know
   its hash, and making photos smaller takes long and gains nothing.
6. The place where Google gives a token is fixed in the code. The key file names
   one too, which could be anyone's.
7. Before the first publish, "Anyone can read it" in `repository test` is a
   note: there is no file to read, and the test sends none.
8. The path of the key file is an argument of `sign-in set`, `--key-file`. It is
   no secret, so nothing asks for it.

"Done when" was not tried against the real host, which needs an account.
