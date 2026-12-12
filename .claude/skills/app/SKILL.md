---
name: app
description: Read this when you change anything in `app/`: the local app's server, its JSON API, or its React front end.
---

# The local app

The local app is a GUI over the same code as the `nntp2` command. What it
does is in "The local app" in the [README](../../../README.md).

## Where code goes

1. `app/api.ts` holds the routes. It takes the paths as an argument, so
   tests run it against a temp content repository. `app/server.ts` only
   reads `config`, checks the origin, and hands everything else to Vite.
2. A route does its work by calling `src/store.ts`, `src/connections.ts`,
   `src/tree.ts`, `src/feed.ts` or `src/git.ts`. Do not write files or run git in `app/`. A feature built
   that way is one the command-line tool cannot reach, and it is tested
   only through HTTP.
3. `app/web/` is the React front end. It talks to the server only through
   `app/web/api.ts`, and keeps no state besides what the server last
   returned. Reload must always show the truth on disk.
4. The front end takes the API's types from `app/types.ts`, which takes them
   from `src/views.ts`. The only code it imports from `src/` is the format
   code, such as `src/connectionline.ts`, for display and checks, so the app
   and the files agree on what a line looks like. It never imports a file
   that uses Node modules.
   `app/web/tsconfig.json` has no Node types, so `npm run typecheck`
   catches a mistake.
5. Write all code in TypeScript, in the front end and in tests.

## Security

1. The server listens on `127.0.0.1` only. Never change that to `0.0.0.0`
   or make it configurable. The API can create keys and run git as the user.
2. Every request goes through `isOwnOrigin` in `app/api.ts` before anything
   else, including the front end's files. A page on another site can make
   the browser send requests to `127.0.0.1`, and DNS rebinding can give such
   a page a matching origin. Checking `Host` and `Origin` stops both.
3. The secret must never appear in a response and must never be accepted
   in a request. A user with an existing key copies the file into place,
   and the app tells them how. `test/server.test.ts` checks every status
   response for the secret.
4. Vite serves only the directories in `server.fs.allow` in
   `app/server.ts`. Never add the repository's root: `me/`, with the key
   file, is under it. Vite's own list of refused names covers `*.key`, but
   the key file's name is a setting.

## The API

1. Every route returns JSON. An error is `{ "error": "<message>" }`, with
   400 for something the user can fix and 500 for anything else. Throw
   `BadRequest` for a 400.
2. A route that changes something returns the new state, such as the new
   `Status`, so the front end never needs a second request to catch up.
3. `GET` routes read only from disk and never use the network. Fetching
   from connections happens only on an explicit `POST`, such as
   `/api/connections/refresh`.
4. A route that publishes refuses unless the body has `"confirm": true`.
   Publishing is permanent, so a stray or repeated request must never
   publish without the user pressing the button that confirms.

## The front end

1. Show the first setup step that is not done, as `ownStatus` reports it.
   Do not let the user skip ahead.
2. Commands shown to the user start with a `cd` to the directory they run
   in, using the real paths from `Status`.
3. Say when something is saved but not published. The publish bar does
   this. Commit and push only from "Publish", after showing the files and
   the warning, never as a side effect of saving.
4. Show warnings about a connection beside that connection, never as an
   error for the whole page.
5. Show strays by name only, under "Not in your profile". Never show a
   profile or content from a stray: nothing in your profile says whose it
   is.
6. Name an author in the feed only by the rules under "Trust" in the
   [README](../../../README.md): `name` from `src/feed.ts`, else the start
   of the public key. Never show the handle a stranger's profile claims.
7. Show a placeholder where content that something refers to is missing,
   and keep its replies and reactions under it. Name its author by the
   same rule as any author. A missing post is normal, not an error. See
   "Reading other people's content" in the [content skill](../content/SKILL.md).
8. Respond to the version the user was looking at: send `item.key`, which
   is versioned, as the `ref`. A placeholder has only the unversioned
   `missing.ref`.
9. Show a connection to copy or paste as the `connection` line in the
   [format](../../../docs/format.md), not as a command. In "Add connection"
   the line is the only state, and the boxes read and write its fields
   through `src/connectionline.ts`. A second copy of a field could disagree
   with the line.
10. Show other people's text only as text, in a React text node. Never put
   it in HTML with `dangerouslySetInnerHTML`, and never render Markdown
   from it without a plan that says how it is made safe.

## Tests

1. Test routes in `test/server.test.ts` through `handleApi` on a server
   with port `0`. The last test starts `app/server.ts` itself, as
   `npm start` does, to check that the API and the front end share a port.
2. There are no browser tests. Keep the front end thin enough that the
   server tests cover what it calls.
