# Local app

## Goal

After cloning nntp2, a user runs `npm start` and opens a page that works out
who they are, takes them through making a key and a profile, and shows their
friends, cloning or fetching each one. We use it to try out every feature
as it is built.

## Design

The behaviour is in "The local app" in the [README](../../../README.md). This
plan adds only how it is built.

1. **Stack.** React 19 and Vite for the front end, in `app/web/`. The
   server, `app/server.ts`, uses `node:http`, with Vite in middleware mode
   during development, so there is one process and one port. There is no
   Express: the API is a handful of JSON routes.
2. **Port.** `PORT`, default `4000`. Listen on `127.0.0.1` only.
3. **API.** Every route returns JSON. Errors are `{ "error": "<message>" }`
   with status 400 for a bad request and 500 otherwise.

   | Route                      | Does                                                    |
   |----------------------------|---------------------------------------------------------|
   | `GET /api/status`          | `{ stage, meDir, keyFile, userid?, profile? }`, where `stage` is `no-repo`, `no-key`, `no-profile` or `ready` |
   | `POST /api/keygen`         | `createKeyFile`. Returns the new status.                |
   | `POST /api/profile`        | Body `{ handle?, bio? }`. Same rules as `nntp2 profile`. Returns the new status. |
   | `GET /api/friends`         | Friends and followed clones, as they are on disk. No network. |
   | `POST /api/friends/refresh` | Clones or fetches every friend, then returns the same as `GET /api/friends`. |

4. **Friends.** A new `src/friends.ts` reads `config.friendsDir`: for each
   clone, its directory name, its remote URL, the time of its last fetch
   (the modification time of `.git/FETCH_HEAD`, or of `.git` if it has
   never fetched), and its profile, verified. It never writes there except
   through `git clone` and `git fetch`. It reads git's own files for the
   fetch time, so the tool keeps no state of its own.
5. **Which profile is a friend's.** Look for `<userid>/profile.txt` using
   the userid from your `friend` line, and verify it against that userid. A
   clone that has a valid profile under a different userid gets a warning,
   not a silent switch. A followed clone has no `friend` line, so take the
   only `<userid>/` directory that holds a valid profile.
6. **Origin check.** Reject any request whose `Host` is not
   `127.0.0.1:<port>` or `localhost:<port>`, and any request with an
   `Origin` that is not `http://` plus one of those. Respond 403.
7. **Front end.** One page with four states, one per `stage`. It calls the
   API with `fetch` and keeps no state of its own besides what the server
   last returned. It shows each friend with their name, handle, userid
   (shortened, full on hover), last fetch time and any warning.

## Steps

1. Add `react`, `react-dom`, `vite` and `@vitejs/plugin-react` and their
   types. Add `npm start`. Give `app/web/` its own `tsconfig.json` with
   `jsx` and the DOM library, and include it in `npm run typecheck`.
2. Write `src/friends.ts` with `listFriends(friendsDir, profile)` and
   `refreshFriends(friendsDir, profile)`, using `src/git.ts` for clone,
   fetch and remote URL.
3. Write `app/server.ts`: the origin check, the routes, Vite middleware.
4. Write the front end: status stages, then the friends list.
5. Try it as facetcounter and, with `NNTP2_ME_DIR`, `NNTP2_FRIENDS_DIR` and
   `PORT`, as brianKantor at the same time.

## Tests

1. `test/friends.test.ts`: with temp git repositories standing in for
   friends, `refreshFriends` clones a missing friend and fetches an existing
   one. A friend whose URL does not exist is reported, and the others still
   load. A profile signed by a different userid gets a warning. A tampered
   profile is treated as missing.
2. `test/server.test.ts`: start the server on a free port against a temp
   content repository. `/api/status` walks `no-repo`, `no-key`,
   `no-profile`, `ready` as the test makes each step. A request with a
   foreign `Host` or `Origin` gets 403. No response ever contains the
   secret.
3. No browser tests yet. The front end is thin; the server tests cover what
   it calls.

## Docs and skills

1. README: mark `app/` as written in the implementation plan.
2. A new `app` skill: where server and front-end code goes, the origin
   check, the rule that the secret never reaches the browser, and that
   everything goes through `src/store.ts`, `src/friends.ts` and
   `src/git.ts`.
3. The commands skill: `src/git.ts` now also clones and fetches.

## Done when

1. `npm start` serves the app at `http://localhost:4000`, and a fresh
   content repository goes from "no key" to "ready" by clicking.
2. With a `friend` line in a profile, "Refresh" clones that friend and
   shows their profile.
3. `npm run check` passes.

## Result

1. `npm start` runs `app/server.ts`: the API from `app/api.ts` and the
   React front end from `app/web/`, through Vite in middleware mode, on one
   port. It was tried as facetcounter on port 4000 and as brianKantor on
   port 4001 at the same time.
2. `src/friends.ts` lists, clones and fetches friends. `src/git.ts` gained
   `clone`, `update` and `remoteUrl`. `src/store.ts` gained `ownStatus` and
   `updateOwnProfile`, which `nntp2 profile` now uses too.
3. Different from the plan: `Status` and `FriendView` live in a new
   `src/views.ts`, as types only. The front end's type check loads every
   file a type comes from, and `src/store.ts` and `src/friends.ts` import
   Node modules.
4. Different from the plan: fetching fast-forwards only when the clone has
   an upstream branch. A repository with nothing pushed yet has none, and
   fetching it is not an error.
5. Tests: `test/friends.test.ts`, `test/server.test.ts`, and shared helpers
   in `test/helpers.ts`. The last server test starts `app/server.ts` itself.
6. Skills: a new `app` skill, and the commands skill covers
   `src/friends.ts`, git never waiting for input, and `src/views.ts`.
7. Left for later: there is still no way to add a friend or to publish, so
   every friends list is empty and each clone in `my-friends/` shows as
   followed with "no valid profile published". See `docs/plans/todo/friend-add.md`
   and `docs/plans/todo/publish.md`.
