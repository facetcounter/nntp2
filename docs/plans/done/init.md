# nntp2 init

## Goal

A new user gets from nothing to a content repository in `me/` in one step,
from the command line or from the local app. They create an empty
`<handle>-nntp2` repository on GitHub, paste its git URL, and the tool
clones it and makes git ignore the key file. The app then moves on to
"Key" by itself.

This is the first of five plans that bring the app to a basic level. Build
them in this order, one branch each: `init`, `publish`, `connect`, `post`,
`reply`. They all change `src/cli.ts`, `app/api.ts` and `app/web/`, so do
not build two at once.

## Design

The workspace is described under "Workspace" in the [README](../../../README.md),
and the setup steps under "The local app".

1. `nntp2 init <git-url>` clones the URL into `config.meDir`, then adds the
   key file to the clone's `.gitignore` if git does not already ignore it.
   It does not create a key. The message says to run `nntp2 keygen` next.
2. The tool does not create the repository on GitHub. The user does that
   first, and the app's first screen says so.
3. An empty repository is fine: a new user's repository has no commits.
4. `init` refuses when `me.dir` already holds something:
   1. If it is a git repository whose `origin` is the same URL, `init`
      only does the `.gitignore` step, so running it twice is safe.
   2. If it is a git repository with a different `origin`, or a directory
      that is not empty and not a repository, it fails and says what is
      there. It never deletes or overwrites.
5. A clone that fails leaves nothing behind. Remove a partly made `me.dir`
   only if `init` created it in this run.
6. When the key file is outside `me.dir`, there is nothing to ignore, and
   the `.gitignore` step is skipped.
7. The `.gitignore` change is not committed. The first `nntp2 publish`
   commits it. See [publish](publish.md).
8. In the app, the "Content repository" step gets a field for the git URL
   and a "Clone" button. The manual command and "Check again" stay, for a
   user who would rather clone by hand.

## Steps

1. `src/store.ts`: move the `.gitignore` code out of `createKeyFile` into
   `ignoreKeyFile(meDir, keyFile)`, and call it from `createKeyFile`.
2. `src/store.ts`: add `initRepository(meDir, keyFile, url)`. It applies
   the rules in Design 4 and 5, calls `clone` from `src/git.ts`, then
   `ignoreKeyFile`, and returns `ownStatus`.
3. `src/cli.ts`: add `init`, taking exactly one positional argument. Add it
   to `USAGE`.
4. `app/api.ts`: add `POST /api/init` with `{ "location": "<git-url>" }`.
   It is a 400 unless the stage is `no-repo`, and a 400 when the clone
   fails, with git's message. It returns the new `Status`.
5. `app/web/api.ts` and `app/web/App.tsx`: the form in `NoRepo`.

## Tests

1. `test/cli.test.ts`, with an empty bare repository standing in for
   GitHub:
   1. `init` makes `me.dir` a git repository whose `origin` is the URL,
      and git ignores the key file there.
   2. Running `init` again with the same URL exits 0 and changes nothing.
   3. `init` with a different URL exits 1, and the repository is untouched.
   4. `init` into a directory that holds a file and is not a repository
      exits 1, and the file is still there.
   5. `init` with a URL that does not exist exits 1, and `me.dir` does not
      exist afterwards.
   6. `init` with no argument exits 2.
2. `test/server.test.ts`:
   1. `POST /api/init` at `no-repo` returns the stage `no-key`.
   2. It is a 400 at any other stage, and a 400 with no `location`.

## Docs and skills

1. README: step 1 under "The local app", and the sentence that says which
   commands are written.
2. The commands skill: `src/store.ts` also sets up the content repository.
3. The app skill needs no change.

## Done when

1. In a checkout with no `me/`, `npm start` shows a URL field, and
   pressing "Clone" with a simulated user's bare repository moves the app
   to the "Key" step.
2. `node src/cli.ts init <url>` does the same from the command line.
3. `npm run check` passes.

## Result

Built as planned, on the branch `init`.

1. `src/store.ts`: `ignoreKeyFile`, now also used by `createKeyFile`, and
   `initRepository`.
2. `src/cli.ts`: the `init` command. A wrong number of arguments is a
   `UsageError`, which prints the usage and exits 2. The other commands
   still exit 1 for a bad option, as before.
3. `app/api.ts`: `POST /api/init`. `app/web/api.ts` and `app/web/App.tsx`:
   the URL field and "Clone" button in `NoRepo`, with the manual command
   and "Check again" kept below them.
4. Tests in `test/cli.test.ts` and `test/server.test.ts`, as listed under
   Tests, plus one for cloning into an empty directory that already exists.
5. README: the status line, the file list, the commands list and step 1
   under "The local app". The commands skill: `src/store.ts` also clones.

Differences from the plan:

1. An empty `me.dir` that already exists is cloned into, and is emptied
   again, not removed, if the clone fails. Design 4 counts only a non-empty
   directory as "holding something", and Design 5 removes `me.dir` only if
   `init` created it.
2. `initRepository` does not run `checkKeyIgnored`. A clone that already
   tracks a key file is caught by `keygen` and, later, by `publish`.
3. Added after trying it: `init` refuses a repository that is not a
   content repository. The plan let any repository through, and the code
   repository was cloned into `me/` by mistake. After cloning, `init`
   lists what is committed at the top of the tree, and allows only
   `.gitignore` and at most one `<public key>/` directory, as "Content
   repositories" in the format says. Anything else fails, and the clone is
   removed as for a failed clone. An existing clone of the same URL is
   checked too, but never removed. A README or license added on GitHub
   when creating the repository counts as something else, so the app and
   the message say to create it empty. `committedTopLevel` in `src/git.ts`
   does the listing.
4. The URL must match `origin` exactly for a second `init` to count as the
   same repository. `git@github.com:a/b.git` and `https://github.com/a/b`
   are treated as different.
