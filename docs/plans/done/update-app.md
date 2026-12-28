# Update from the app

## Goal

A user can bring their copy of nntp2 up to date from the app. When a new
version is available, the app says so at the bottom left, under what it is
doing now, and one button gets the new code, installs what it needs and
starts the app again, with no terminal.

This is the code repository only. "Fetch" already does the same for the
copies of connections, and nothing here reads or writes `me/` or
`connections/`.

## Design

### The verbs

| Verb | Reads or changes | Input | Result | Command | Route |
|------|------------------|-------|--------|---------|-------|
| `app show` | reads | none | `AppState` | `app show` | `GET /api/app/show` |
| `app check` | changes | none | `AppState` | `app check` | `POST /api/app/check` |
| `app update` | changes | `commit` | `AppState` | `app update` | `POST /api/app/update` |

1. The names are the ones the [verbs skill](../../../.claude/skills/verbs/SKILL.md)
   asks for. Define the three in `src/verbs/app.ts`.
2. `app show` reads only from disk: what is checked out, and what
   `origin/main` was when it was last fetched.
3. `app check` runs `git fetch origin main` and changes no file the user
   sees. It is the only one that uses git over the network. The page runs it
   with every "Fetch" and "Fetch and publish", and when the user presses
   "Check for updates", so that people hear of a new version without looking
   for one. The app does not check when it opens, because that would tell the
   host each time someone opens it.
4. `app update` moves the checkout to `commit`, the full hash of the newest
   commit the user was shown. It refuses if `origin/main` is now another
   commit. An update runs new code that can read the key file, so the user
   gets what they saw and nothing newer. The command takes the commit from
   what it lists, then asks, as `publish` does; `--yes` skips the question.

`AppState`, in `src/views.ts`:

| Field | What it is |
|-------|------------|
| `root` | The checkout, for the commands the page shows |
| `origin` | Where updates come from, or absent |
| `commit`, `date` | What is checked out |
| `checkedAt` | When `origin` was last fetched, or absent |
| `updates` | The commits to come, newest first: `commit`, `subject`, `date`. Merge commits are left out, because their subject names a branch and says nothing to a user |
| `target` | The hash to send to `app update`, or absent when there is nothing new |
| `blocked` | One sentence on why the app cannot update this checkout, or absent |
| `commands` | What to run in a terminal instead, starting with `cd`, or empty |

The command with `--json` and the route give the same `AppState`, as the
verbs skill asks of every verb. What is true only of a running server is
therefore not in it. `GET /api/server` gives that, as `ServerState`:

| Field | What it is |
|-------|------------|
| `startedAt` | When this server started |
| `stale` | Whether the code on disk is no longer what this server started from |

It is not a verb and has no command: it is about the process that answers,
and a command is a process of its own.

### When it refuses

An update only ever moves `main` forward. It never merges, rebases, resets,
stashes or switches branch, so it cannot lose work. Each of these sets
`blocked`:

1. The code was not cloned with git, or has no `origin`.
2. The checkout is on a branch other than `main`, or on none. This is every
   worktree and every branch being worked on.
3. A tracked file is changed.
4. `HEAD` has a commit that `origin/main` does not.
5. The update adds a file where there already is one. Git refuses to write
   over an untracked file but writes over an ignored one without a word, so
   check each added path before starting.
6. The update changes `mise.toml` or `install/Brewfile`. It needs another
   Node or another tool, which the running app cannot give itself.
   `commands` is then `cd <root>`, `git pull --ff-only`,
   `install/install.sh` and `npm start`.

### How an update runs

Everything that can fail for an ordinary reason happens while the old code
still runs.

1. **Prepare.** Check the list above again. If `package-lock.json` differs
   between `HEAD` and `commit`, empty `.update/` at the root, write
   `package.json` and `package-lock.json` from `commit` into it, and run
   `npm ci` there. A failure, such as no network, deletes `.update/`, is
   shown in the page, and has changed nothing.
2. **Answer.** The route sends its result now. The page then knows that the
   app is about to restart. This is the one route that cannot send the state
   after its change, because the server that would send it is gone.
3. **Stop.** Close Vite, then the HTTP server, and wait for requests in
   flight. Vite goes first: it watches the files, and would send the new
   front end to a page that still talks to the old server.
4. **Switch.** `git merge --ff-only <commit>`. Then, if there is one, put
   `.update/node_modules` in place of `node_modules` with two renames, and
   delete the old one. If the second rename fails, put the old one back.
5. **Start again.** `process.execve` replaces the process with a new one
   running the same command. It keeps the process id, the terminal and the
   port, so Ctrl-C still works, and `npm run sim` does not notice. If
   step 4 failed, start again all the same and print the error in the
   terminal. The page comes back and still offers the update.

`nntp2 app update` does steps 1 and 4. If the app is running then, or if the
user ran `git pull` themselves, `stale` becomes true and the page says to stop
the app and run `npm start`. The same happens to the other servers of
`npm run sim`, which share one checkout.

### Secrets

1. Run `npm ci` without `NNTP2_GITHUB_TOKEN` in its environment. Packages can
   run scripts when they are installed.
2. Start again with the environment the process was first given, and not
   with `process.env`, which by then holds what `.env` held. A variable that
   is set wins over the file, so the app would otherwise keep an old token
   after the user changed `.env`.

### In the page

A box at the foot of the left column, under `Operations`, the box that says
what the app is doing. Before the setup steps are done there is no left
column, and it is under the step, because an update may fix the one the user
is stuck on. It is also under the error when the user's own profile is in a
newer format than the app reads. The app then shows nothing but "Update
nntp2, then try again", so this is where the button matters most.

1. With nothing new, it is one quiet line: the date of the code that is
   running, and "Check for updates".
2. With updates, it says "A new version of nntp2 is available" and has
   "Update". That opens a `Dialog` that says how many changes there are, lists
   their subjects as plain text and the address they come from, and says that
   your content is not touched, that the app restarts, and that anything typed
   and not posted is lost. "Update now" starts it.
3. With `blocked` and something new, the button is "How to update", and the
   `Dialog` shows that sentence and any `commands`, and no "Update now". With
   nothing new, `blocked` is not shown.
4. After "Update now" is answered, the box says "Restarting…" and
   `useServer` reads `GET /api/server` every half second until `startedAt`
   changes, then reloads the page. Errors while the server is away are
   expected and not shown. After a minute it stops and says to look in the
   terminal. Vite's own client also reloads the page when the server comes
   back. Either may be first.
5. After the reload the box shows what the server says, so a failed
   switch shows as an update still on offer.
6. The dialog shows the errors of an update. `Operations` shows every change
   too, but it is not in the page until the setup steps are done. A check that
   fails during a "Fetch" is not an error of the fetch, and only leaves the
   box as it was.
7. With `stale`, every page says above its content to stop the app and run
   `npm start`, because the page and the server may no longer agree.

### Where the code goes

| File | What it gets |
|------|--------------|
| `src/git.ts` | `fetchMain`, `commitsBetween`, `changedBetween`, `fileAt`, `fastForward`, `hasTrackedChanges` |
| `src/update.ts` | New, Node only: `appState(root)`, `checkForUpdate(root)`, `prepareUpdate(root, commit, env)`, `applyUpdate(root, commit)`. It takes `root` as an argument and does not import `src/config.ts`, so a test can point it at a temp clone |
| `src/config.ts` | `startEnv`, a copy of `process.env` from before `loadSecrets` runs |
| `app/api.ts` | The three routes and `GET /api/server`. `handleApi` takes one more argument: `root`, `startedAt`, the commit the server started from, and `restart(commit)`, called after the answer is sent |
| `app/server.ts` | `restart`: steps 3 to 5 |
| `app/web/queries.ts`, `app/web/Update.tsx` | `useAppState`, `useServer`, the mutations, and the box, which `App.tsx` shows under `Operations` and under a setup step |
| `.gitignore` | `/.update/` |

## Steps

1. `src/git.ts` and `src/update.ts`: `appState` and `checkForUpdate`, with
   each reason for `blocked`.
2. `prepareUpdate` and `applyUpdate`, and `/.update/` in `.gitignore`.
3. `src/verbs/app.ts`, the list in `src/verbs/index.ts`, and the commands
   `app show`, `app check` and `app update` in `src/cli.ts`.
4. What `app/api.ts` needs beyond the routes, which the list gives. Refuse a
   second update while one runs.
5. `startEnv`, and `restart` in `app/server.ts`.
6. The box under `Operations` and under a setup step, the check with every
   fetch, and the notice for `stale`.
7. The three verbs in `site/verbs.ts`. `test/site.test.ts` compares it with
   `src/verbs/index.ts`.

## Tests

`test/update.test.ts` uses temp clones of a bare repository that holds a
small tree, never this checkout. A stand-in for `npm` on `PATH` writes down
how it was called, as `test/install.test.ts` does, so nothing is installed.

1. `appState` before and after `checkForUpdate`: nothing new, then the new
   commits, newest first and with no merge commits. `appState` alone does not
   see a commit that was only pushed.
2. Each of the six reasons sets `blocked`, and `prepareUpdate` refuses for
   each and leaves `HEAD` and every file as they were. The fifth is tested
   with an ignored file, whose content must survive.
3. An update moves `HEAD` to `commit`. `me/` and `connections/`, with files
   in them, are the same before and after.
4. `npm ci` runs only when `package-lock.json` changed, in `.update/`, and
   with no `NNTP2_GITHUB_TOKEN`. When it fails, `HEAD` and `node_modules`
   are as they were and `.update/` is gone.
5. A `commit` that is not what `origin/main` is now is refused.

`test/server.test.ts`:

1. `GET /api/app/show` does not fetch. `POST /api/app/update` calls
   `restart` once, after the answer, and not when it refuses. The secret is
   in none of the answers.
2. `app/server.ts`, started from a temp clone with `node_modules` linked
   to this checkout's, with no change to `package-lock.json`: after an
   update it answers on the same port with the same process id, a new
   `startedAt` from `GET /api/server` and the new commit, and serves the new
   front end.

In `app/web/`: "Fetch" also checks, and one that fails is not an error of the
fetch; the box in each state, with and without the left column.

`test/cli.test.ts`: `app update` with no terminal and no `--yes` exits with
`2` and changes nothing.

By hand, in a clone of your own with a bare repository as its `origin`: an
update that changes `package-lock.json` while the page is open. The page
reloads by itself into the new version, and Ctrl-C still stops the app.

## Docs and skills

1. README: "Updating" after "Getting started"; `app show`, `app check` and
   `app update` in the command list; the box under "The left column" in "The
   local app", and that "Fetch" also looks for a new version;
   `src/update.ts` in the file list.
2. Commands skill: "Where code goes" names `src/update.ts`. A rule that an
   update only moves `main` forward, with the reason.
3. App skill: "The API" says that only `app check` and the fetches of
   connections use git over the network, and why `app update` answers before
   it is done. "Security" says that the app runs new code only after the
   user has seen the commits, and only the commit they saw.
4. Verbs skill: `GET /api/server` is the one route that is not a verb, and
   why.
5. Structure skill: `.update/` is a cache that can be deleted at any time.

## Done when

With a clone one commit behind its `origin`, "Fetch" makes "A new version of
nntp2 is available" show at the bottom left, "Update" lists that commit,
"Update now" brings the page back on the new code with no terminal,
the same clone on another branch says why it will not update, and
`npm run check` passes.

## Result

Built as planned: the verbs `app show`, `app check` and `app update` in
`src/verbs/app.ts` over the new `src/update.ts`, `GET /api/server`, the restart
in `app/server.ts`, and the box in `app/web/Update.tsx`. The tests are in
`test/update.test.ts`, `test/server.test.ts`, `test/verbs.test.ts`,
`test/cli.test.ts`, `test/secrets.test.ts` and beside the front end's code.

The update that changes `package-lock.json` was run once by script, with
`npm start` in a terminal of its own, a real `npm ci` and the page open in
Chrome. The page loaded once into the new version, the process id stayed the
same, and Ctrl-C then stopped the app. It has not been run on Linux.

What differs from the plan:

1. `applyUpdate` puts the packages in place before it moves the commit, and
   not after. The plan had it that a failed switch leaves the update on offer.
   With the commit moved first, a failure with the packages would have left the
   new code on the old packages and nothing on offer to put it right.
2. `commit` and `date` can be absent, when the code is not in a git
   repository.
3. The address in `origin` is shown without a name or a password, because one
   over HTTPS can hold a token.
4. The server waits at most five minutes for requests in flight, and answers
   any new one with 503. A request that hangs would otherwise keep the app
   from ever coming back.
5. A change to the user's content does not read the state of the code again.
   It cannot change it, and reading it runs git about ten times.
6. The commands to run are shown joined with `&&`, with the path quoted, so
   that nothing runs in the wrong directory when the `cd` fails.
7. `src/git.ts` also got `commitAt`, `isAhead`, `lastFetchOf` and
   `hasUntracked`, and the page got `app/web/useRestart.ts` and
   `app/web/reload.ts`.
8. `nntp2 app update` lists what the last check found and does not check by
   itself, so that `app check` stays the only verb that uses the network.
