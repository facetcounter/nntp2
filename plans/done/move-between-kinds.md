# Move between any two places

## Goal

A user can move from any place they publish to any other, and the people who
read them follow: from a git host to a bucket, from a bucket to a web server,
back to a git host, or between two of one kind. While the move lasts, each
publish reaches both places.

## Design

[move-host](../done/move-host.md) built this between two git addresses, and
"Moving" in the [format](../../docs/format.md#moving) has the `location`
header and what a reader does. Neither changes. This plan makes the same move
work for a place of any kind, with one piece of code.

It waits for static hosting, which brings the second kind of place.

### What was decided

1. A profile names one place that people read. Publishing to two is for the
   time of a move and for nothing else.
2. There is one move for every kind. The move that is built is written again
   on top of what this plan defines, and is not kept beside it.
3. A kind of place that comes later adds its upload and nothing to the move.

### A place

A place is where the user publishes. `me/` knows it as a git remote: `origin`
is the place now, and `nntp2-before-move` is the old one while a move lasts.
The remote's URL is the address people read, and for a place that is not a
git repository the remote also has the settings of its target, as
static-hosting keeps them.

`src/own/places/` has one file for each kind, `git.ts` and `files.ts`, and
each gives the same five functions for a remote of `me/`:

1. `address`: the address people read, with no sign-in in it.
2. `holds`: what is there now, read with no sign-in. One of: nothing, the
   commit or the index of a commit that `me/` has, or something else.
3. `send`: put one commit there, with the sign-in of the place. For git it
   is the push that exists. For files it is the upload of static-hosting.
4. `sent`: the commit it last got, from `refs/remotes/<remote>/<branch>`,
   which both kinds set. It uses no network.
5. `check`: read the place with no sign-in and say whether a commit is what
   people get there.

`placeOf(meDir, remote)` looks at the address and gives the right one.
Nothing outside `src/own/places/` asks what kind a place is. `src/own/move.ts`,
`src/own/place.ts` and the second send in `src/own/publish.ts` use these
five, and the functions for the old place in `src/git.ts`, such as
`pushBeforeMove`, go into `git.ts` here.

### Moving

`repository move <address>` takes an address of either kind, with `--push`
for a git one and the settings of a target for a files one, as
`repository init` takes them. The steps are those of move-host, said for any
place:

1. Refuse before the setup is complete, with the `branch` setting on, and
   while another move lasts.
2. The new place has to hold nothing, or what `me/` has: for git, only
   commits that `me/` has, and for files, the index of a commit that `me/`
   has. Anything else is refused, and nothing there is overwritten.
3. `send` the last published commit, and not `HEAD`.
4. `check` it. If people do not get it, stop, with nothing changed in `me/`.
5. The remote `origin` becomes `nntp2-before-move`, with its settings, and a
   new `origin` gets the new address and settings.
6. Sign the profile with the new `location`.

The transition is as it is now: a publish sends to `origin` and then the same
commit to the old place, a place that cannot be reached is a warning and is
tried again, and `repository move --finish` ends it, with its question when
the old place never got the new `location`.

### What is different for a place with no history

1. A bucket or a web server has the files of one commit and no more. That is
   enough: the profile there has the `location`, and a reader needs only
   that to be told.
2. After `--finish` it says, for any kind: "Leave the old place as it is.
   People who have not fetched since you moved find you through it." For a
   place that is not a git host it adds that the place may cost money, and
   that taking it away loses only those people.
3. `--finish` removes the old remote and its settings. The sign-in of the old
   place stays in `.env`, and the message names the lines the user may
   delete.
4. A user's other computer is stopped by `holds`, as git stops it now: the
   place has something that `me/` there does not have.

### The people who read

Nothing new is built. A reader learns of a move from the verified profile at
the address in its `connection` line, whatever kind the two addresses are,
and `connection move` makes the copy again when the kind changes, as
static-hosting says. Two files addresses are the same when their hosts are
the same without regard to case and their paths are the same.

### The app

"Move to another place" on the card "Where you publish" asks the question of
the first setup step, "Where should your posts be kept?", with the same
answers, and without the place the user is at. Choosing one shows its boxes,
and three sentences on what will happen.

### Left out

1. Publishing to two places for any reason but a move.
2. Moving on a branch.
3. Taking the files away from the old place.

## Steps

1. `src/own/places/git.ts`, with the built move changed to use it and
   nothing else changed. Every test of move-host still passes.
2. `src/own/places/files.ts`, on the upload of static-hosting.
3. `repository move` with a files address, to it and from it.
4. The words in `src/moving.ts` for a place that is not a git host.
5. The app: the question in "Move to another place".

## Tests

Against local bare repositories and the `directory` target, with no network:

1. Each of git to files, files to git and files to files: the new place gets
   the last published commit, `origin` changes, the profile has the
   `location`, and a publish in the transition reaches both.
2. A new place that holds something else is refused, and is as it was.
3. A new place that people cannot read stops the move, and `me/` is as it
   was.
4. An old place that cannot be reached is a warning, and the next publish
   sends there again.
5. `--finish` removes the old remote and its settings, asks first when the
   old place never got the `location`, and names the lines in `.env`.
6. A second move is refused until the first is finished.
7. Someone who reads the user at the old place, of each kind, is told, and
   after `connection move` reads the new one.
8. No test outside `src/own/places/` names a kind.

## Docs and skills

1. README: "Moving to another place" and "When someone you read has moved"
   say any place. The command list has the new options.
2. `docs/format.md`, "Moving": when two addresses that are not git ones are
   the same.
3. The [moving skill](../../.claude/skills/moving/SKILL.md): a place and its
   five functions, and that nothing else asks the kind.
4. `docs/walkthrough.md`: the scenario of a move, to a place of another kind.

## Done when

1. Phil, who publishes on GitHub, moves to a folder that a web server gives
   out. Brian fetches, is told, follows, and sees what Phil posts next.
2. Phil moves back, and Brian follows again.
3. `npm run check` passes.

## Result

`repository move` takes a place of any kind, and a move between two kinds is
the same code as one between two git hosts.

1. `src/own/places/kind.ts` has `Place`, `placeOf` for a remote of `me/` and
   `placeAt` for the place a move goes to before it is a remote.
   `src/own/places/git.ts` and `src/own/places/files.ts` give its functions.
   `src/own/move.ts` and `publishOldPlace` in `src/own/place.ts` use only
   those, and `test/moveplaces.test.ts` checks that neither names a kind.
2. `src/git.ts`: `remoteUrl` and `pushUrl` take a remote, `sentTo` and
   `noteOn` take the place of `commitBeforeMove` and `pushBeforeMove`, which
   are gone, `commitsChanging` lists the commits that changed a file, and
   `keepBeforeMove` copies the `nntp2-` settings of `origin`.
   `src/own/publish.ts` changed in one line, to give the public key to
   `publishOldPlace`.
3. `src/own/upload.ts` uploads to a place that is not `origin` with
   `UploadTo`. `src/own/target.ts` reads the settings of any remote, takes
   them out with `undefined`, and gives `signInNames`.
4. `repository move` takes the options of a static host's target, as
   `repository init` does, and `--name` for a repository on GitHub. `--finish`
   gives `left`, and `oldPlaceNote` in `src/moving.ts` says the words for any
   kind from it.
5. The app: "Move to another place" asks "Where should your posts be kept?"
   with `PLACES` from `app/web/Profile.tsx`. The boxes of a static host are in
   `app/web/StaticFields.tsx`, which the first step uses too.
6. Tests: `test/moveplaces.test.ts`, for each of git to files, files to git
   and files to files, and for the refusals, the warning, `--finish` and
   moving back. Every test of move-host passes as it was, except for the
   sentence after `--finish`.
7. Tried by hand on real buckets, with `nntp2-hosting-test`: `r2Test` moved
   from Cloudflare R2 to a prefix of the Amazon S3 bucket, published to both,
   `s3Test` was told, the move ended and named the R2 lines of `.env`, and
   `r2Test` moved back to R2 and ended again. The files under the prefix were
   deleted afterwards.

What differs from the plan:

1. `Place` has a sixth function, `left`, for what is said after `--finish`.
   Otherwise `finishMove` would have to ask the kind of the old place.
2. `check` returns why people do not get the commit, and not a yes or a no,
   so that the message of a git host can still name the default branch.
3. `holds` of a static host finds the commit by the bytes of the index, in the
   commits that `HEAD` has. A place that holds only someone else's tree holds
   "nothing" for the user, because a folder can be shared with a site.
   `holds(false)` looks only at what people read, the branch of a git
   repository, for the old place: another branch there can be of another
   checkout, as with the `branch` setting, and must not stop the move.
4. The answer "GitHub" in the app needed `--name`, which finds or makes the
   repository as `repository create` does. It is a function of its own in
   `src/verbs/repository.ts`, beside `repositoryCreate`, so that git-hosts,
   which changes `repository create`, can take both in hand at once. GitHub
   is left out of the answers only for someone who is on GitHub.
5. "Done when" 1 and 2 need a folder behind a public web server, and the
   folder of `nntp2-hosting-test` is not set up. They are scenario 35 of the
   walkthrough, by hand.
