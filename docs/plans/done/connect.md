# nntp2 connect

## Goal

A user can add a connection by giving the location of someone's content
repository: `nntp2 connect <location>`, or the "Add connection" form in the
local app. The tool copies the repository, reads its profile to learn the
public key and handle, and adds a `connection` line to the user's profile.
Until this exists the app has no connections to show.

Build this after [publish](publish.md).

## Design

The `connection` header is under "Connections" in the
[format](../../format.md). How copies are named and what a stray is
are under "Workspace" in the [README](../../../README.md). "Trust" there says
why the user must check the public key.

```
nntp2 connect <location> [--alias <a>] [--key <public key>]
```

### What connect does

1. The user must have a profile. Otherwise it fails and says to run
   `nntp2 profile --handle <h>` first.
2. Clone `<location>` into a temporary directory inside the connections
   directory, named `.incoming-` and random characters. Names that start
   with a dot are never listed as strays.
3. Find the valid profiles in the clone. There must be exactly one.
   1. None: fail with "this repository has no profile yet. Ask its owner
      to publish one, then try again."
   2. More than one: fail and list their public keys. A content
      repository holds one user.
4. Fail when:
   1. `--key` was given and is not the profile's public key. The message
      shows both.
   2. The public key is the user's own.
   3. The user already has a connection to that public key. The message
      says what it is called.
5. Work out the directory name with `dirName`: the alias, else the handle
   in their profile, else the start of the public key. Fail when another
   connection or a stray already has that name, and say to pass
   `--alias`. The tool never picks an alias for the user.
6. Add the `connection` line to the user's profile, with `type=pull`, the
   location, the handle from their profile and the alias if given. Sign
   the profile with a new `updated` time.
7. Rename the temporary directory to its real name.

On any failure, delete the temporary directory and leave the profile as it
was. If step 7 fails after step 6, the connection shows as "not fetched
yet", and "Fetch all" repairs it.

### What it says

1. It prints the public key, the handle and the directory, and then:
   "Check that this is the public key they gave you."
2. It says the connection is public once published: anyone who reads your
   profile can see whom you pull from.
3. It says nothing is published until `nntp2 publish`.

### In the app

"Add connection" sits above the list of connections. It has a field for
the location, and optional fields for an alias and for their public key.
After adding, the new connection shows in the list with its public key in
full, and the same three messages.

Removing a connection stays with `docs/plans/todo/disconnect.md`.

## Steps

1. `src/store.ts`: `addOwnConnection(meDir, identity, connection)`. It
   starts from the profile on disk and keeps everything else in it, as
   `updateOwnProfile` does.
2. `src/connections.ts`: `connect(meDir, identity, connectionsDir,
   { location, alias, key })`, which follows "What connect does" and
   returns the new `ConnectionView`. Validate the alias with `HANDLE` and
   the key with `PUBLIC_KEY` before cloning anything.
3. `src/cli.ts`: `connect`, with one positional argument. Add it to
   `USAGE`.
4. `app/api.ts`: `POST /api/connections` with
   `{ "location", "alias"?, "key"? }`. It returns `Connections`. Every
   refusal above is a 400.
5. `app/web/`: the form. Move the connections section out of `App.tsx`
   into `app/web/Connections.tsx`.

## Tests

Use `publishedUser` from `test/helpers.ts` for the other person.

1. `test/connections.test.ts`:
   1. `connect` adds one `connection` line with the right key, type,
      location and handle, makes the copy in a directory named by the
      handle, and `listConnections` shows it with no warnings.
   2. With an alias, the directory and the line use the alias.
   3. Unknown headers and existing connections in the profile survive.
   4. It fails, changes nothing in the profile and leaves nothing in the
      connections directory, for each of: a repository with no profile, a
      repository with two profiles, a `--key` that does not match, the
      user's own repository, a public key already connected, a directory
      name taken by another connection, a directory name taken by a
      stray, a bad alias, and a location that cannot be reached.
2. `test/cli.test.ts`: `connect` prints the public key and says it is not
   published. With no profile it exits 1 and names the command to run.
3. `test/server.test.ts`: `POST /api/connections` returns the new
   connection in `Connections`. A location that cannot be reached is a
   400, and so is a missing `location`.

## Docs and skills

1. README: the `connect` line in the command list, with `--key`, the
   sentence that says which commands are written, and "Pulling from your
   connections" under "The local app".
2. The commands skill, under "Connections": `connect` is the one place
   that adds a copy for a new connection, and it writes the profile
   before the copy gets its name.
3. The app skill needs no change.

## Done when

1. Running the app as brianKantor, pasting philLapsley's location into
   "Add connection" shows philLapsley in the list with his profile and
   public key, and brianKantor's profile file has the new line.
2. `npm run check` passes.

## Result

`nntp2 connect` and the app's "Add connection" form are built as planned.

1. `src/store.ts`: `addOwnConnection`, which refuses when there is no
   profile or the public key is already connected.
2. `src/connections.ts`: `connect` and `ConnectError`. Every refusal is a
   `ConnectError`, which `app/api.ts` turns into a 400.
3. `src/cli.ts`: `connect`, in `USAGE`.
4. `app/api.ts`: `POST /api/connections`. Empty `alias` and `key` fields
   count as absent, since the form always sends them.
5. `app/web/Connections.tsx`: the connections list, moved out of
   `App.tsx`, with the form and a panel that shows the new connection's
   public key in full and the two notes. `PublicKey` and `when` moved to
   `app/web/common.tsx`, since both screens use them. After adding, the
   app reloads the status, so the publish bar shows the new profile.
6. Tests in `test/connections.test.ts`, `test/cli.test.ts` and
   `test/server.test.ts`. The command-line tests now set
   `NNTP2_CONNECTIONS_DIR` to a temp directory, so no test can write in
   the real `connections/`.
7. README: the command list, the `connect` rule, the status line and
   "Pulling from your connections". The commands skill: `connect` under
   "Connections", and "Acting as a user" now says what a command may do
   in the connections directory.

Differences from the plan:

1. `connect` also refuses a location that is empty or holds whitespace,
   before cloning, since a `connection` value cannot hold a space.
2. A name taken by another connection is compared without case, so two
   copies cannot collide on a case-insensitive file system such as macOS.
3. "Done when" 1 was checked with two throwaway users on local bare
   repositories, through the real server, instead of brianKantor and
   philLapsley: philLapsley had not published yet, so there was no
   profile to connect to.
