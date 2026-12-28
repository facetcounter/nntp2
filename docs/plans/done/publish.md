# nntp2 publish

## Goal

A user can send what they have written to the world: `nntp2 publish`, or
the "Publish" button in the local app, verifies their tree, commits it and
pushes it. Before this, nothing a user writes reaches anyone else. The app
always shows whether there is anything saved and not yet published.

Build this after [init](init.md).

## Design

What a content repository holds is under "Content repositories" in the
[format](../../format.md). "Published is permanent" in the
[content skill](../../../.claude/skills/content/SKILL.md) says what the user
must be told.

### What publish does

In this order, stopping at the first step that fails:

1. Check that git ignores the key file and does not track it, with
   `checkKeyIgnored`.
2. Read the user's tree, `<public key>/`, and verify every file in it.
   The user must have a profile. If any file has a problem, list every
   problem and commit nothing.
3. Stage `<public key>/`, and `.gitignore` if there is one. Nothing else in
   the repository is staged, so a stray file is never published by
   accident.
4. If anything is staged, commit it. The message is `Publish` followed by
   the time in RFC 3339 form, such as `Publish 2026-12-11T17:02:09Z`.
5. If the branch has commits its upstream does not have, or has no
   upstream yet, push with `git push -u origin HEAD`.
6. If there was nothing to commit and nothing to push, say "Nothing to
   publish" and succeed.

A push that fails leaves the commit in place. The message passes on what
git said, and the next `publish` tries the push again. Publish never
pulls, merges or forces.

`index.json` is not rebuilt, because its shape is not in the format yet.
That stays with `docs/plans/todo/index-json.md`.

### Who the commit is by

The commit is made as the handle, with the address
`<public key>@nntp2.invalid`, passed to git with `-c user.name` and
`-c user.email`. The content repository is public, and the user's own git
configuration may hold an email address they never meant to publish with
their content. Identity in nntp2 is the public key, so that is what the
commit carries.

### Reading a tree

Publish needs every file in a tree checked. The feed, in [post](post.md),
needs every item in a tree. Both use one walker, in a new Node-only file,
`src/tree.ts`:

```ts
readTree(repo: string, publicKey: string): Promise<Tree>

interface Tree {
  profile?: Profile;
  items: Item[];        // every version that verifies
  problems: Problem[];  // { path, reason }, path relative to the repository
}
```

1. `profile.txt` is read with `readProfile`, and
   `<contentid>/<version>.txt` with `readItem`, each given the key its
   path says it should have.
2. `index.json` is skipped.
3. Anything else under `<public key>/` is a problem: a file that does not
   verify, a file whose path does not match its headers, or a name the
   format does not have.
4. `readTree` never throws for one file. A tree that does not exist is an
   empty `Tree`.

### What is not published yet

`src/views.ts` gets:

```ts
interface PublishState {
  changes: readonly string[];   // changed paths not yet committed
  unpushed: number;             // commits not yet pushed
  problems: readonly string[];  // what would stop a publish
}
```

`changes` comes from `git status --porcelain` on the paths in step 3.
`unpushed` counts the commits the upstream does not have, or every commit
when there is no upstream. Neither uses the network.

### The warning

There is no record of whether the user has seen the warning, because the
tools keep no state outside content repositories. So it is shown on every
publish:

> Publishing is permanent. Anyone can copy what you publish, and you
> cannot take those copies back. Removing something later only changes
> what your own repository serves from then on.

1. `nntp2 publish` prints the files it will publish and the warning, then
   asks "Publish? [y/N]". `--yes` skips the question. When standard input
   is not a terminal and `--yes` is absent, it exits with 2 and publishes
   nothing.
2. In the app, "Publish" opens a panel with the same list and warning, and
   a second button that does it. The route refuses without
   `"confirm": true`, so nothing can publish by accident.

## Steps

1. `src/tree.ts`: `readTree`, with `test/tree.test.ts`.
2. `src/git.ts`: `changes(dir, paths)`, `commit(dir, paths, message,
   author)`, `unpushed(dir)` and `push(dir)`. `push` uses the same quiet
   environment as `clone`, so it never waits for a password.
3. `src/store.ts`: `publishState(meDir, keyFile)` and
   `publish(meDir, keyFile)`, which returns the new `PublishState` and
   what it did.
4. `src/cli.ts`: `publish [--yes]`. Change the `profile` message to say
   "Run `nntp2 publish` to publish it".
5. `app/api.ts`: `GET /api/publish` returns `PublishState`.
   `POST /api/publish` with `{ "confirm": true }` publishes and returns
   the new `PublishState`. Problems and a failed push are 400s.
6. `app/web/`: a bar on the "Ready" screen that says "Everything is
   published" or "3 changes not published", with the "Publish" button and
   its panel. Put it in its own file, `app/web/Publish.tsx`.
7. Add a line to `docs/plans/todo/index-json.md`: `publish` must rebuild the
   index once it exists.

## Tests

`test/helpers.ts` gets a helper for a user whose `me/` is a clone of an
empty bare repository, with a key and a profile not yet committed.

1. `test/tree.test.ts`: a tree with a profile and two versions of an item
   reads back with no problems. A file with a broken signature, an item
   stored under the wrong content id, and a file named `notes.txt` are
   each one problem, and the good items are still returned.
2. `test/cli.test.ts`:
   1. `publish --yes` commits the profile and `.gitignore`, and the bare
      repository has them. The commit's author is the handle and
      `<public key>@nntp2.invalid`. The key file is not in the commit.
   2. A second `publish --yes` says there is nothing to publish.
   3. A file outside `<public key>/` is not committed.
   4. A tampered file in the tree stops the publish, the message names
      the file, and nothing is committed.
   5. With the key file tracked by git, publish refuses.
   6. With an unreachable `origin`, publish exits 1, the commit exists,
      and after the remote is put back `publish --yes` pushes it.
   7. Without `--yes`, and with no terminal, it exits 2 and commits
      nothing.
3. `test/server.test.ts`: `GET /api/publish` lists the unpublished profile.
   `POST /api/publish` without `confirm` is a 400. With it, the state
   comes back empty and the bare repository has the commit.

## Docs and skills

1. README: the `publish` line in the command list, `src/tree.ts` in the
   file list, "The local app", and item 4 under "Workspace".
2. The commands skill: `src/tree.ts` joins the files that use Node
   modules, rule 3 under "Messages and exit codes" names `nntp2 publish`,
   and a new section on publishing covers what is staged and who the
   commit is by.
3. The app skill: rule 3 under "The front end" no longer says nothing in
   the app commits or pushes. Add that a route which publishes needs
   `confirm`.
4. The content skill: rule 4 under "Published is permanent" says the
   warning is shown on every publish.

## Done when

1. As a simulated user with an empty repository, make a profile in the
   app, press "Publish" and confirm. A fresh clone of the bare repository
   holds the signed profile and no key file.
2. `npm run check` passes.

## Result

Built as planned. `nntp2 publish [--yes]` and the app's publish bar verify
the tree, commit `<public key>/` and `.gitignore`, and push.

Files: `src/tree.ts` (new), `src/git.ts` (`changes`, `commit`, `unpushed`,
`push`), `src/store.ts` (`publishState`, `publish`, `PublishError`),
`src/views.ts` (`PublishState`), `src/ref.ts`, `src/cli.ts`, `app/api.ts`,
`app/types.ts`, `app/web/Publish.tsx` (new), `app/web/useAction.ts` (new),
`app/web/App.tsx`, `app/web/api.ts`, `app/web/style.css`,
`test/tree.test.ts` (new), `test/cli.test.ts`, `test/server.test.ts`,
`test/helpers.ts` (`newUser`, `remoteFiles`), the README, the commands, app
and content skills, and `docs/plans/todo/index-json.md`.

Differences from the plan:

1. The author is set with `GIT_AUTHOR_*` and `GIT_COMMITTER_*` in git's
   environment, not with `-c user.name` and `-c user.email`. Those
   variables override `-c`, so a user who sets them would otherwise
   publish their own name and email. The commit also passes
   `-c commit.gpgsign=false` and `--no-verify`, so a global signing setting
   or hook cannot attach the user's own identity or block the commit.
2. `changes` also lists deleted files, and the commit includes the
   deletions, so removing a file from the tree publishes its removal.
3. A profile with no handle commits under the start of the public key.
4. `ID` and `VERSION` are exported from `src/ref.ts` for `readTree`.
5. `useAction` moved out of `App.tsx` into `app/web/useAction.ts`, so
   `Publish.tsx` can use it.
6. `nntp2 init` and the app's profile form also now name "Publish" as the
   way to publish, not "commit and push".
7. The "Publish" button is disabled while there are problems, which are
   listed in the bar.
