# nntp2 disconnect

## Goal

A user can remove a connection: the line goes from their profile and its
copy goes from `connections/`, from the command line or the app.

## Design

Connections are under "Connections" in the [format](../../docs/format.md).
Withdrawing one is deleting its line.

1. `nntp2 disconnect <name>`. `<name>` is the connection's public key, or
   the name its copy has, `dirName`, compared without case. If it matches
   more than one connection, it fails and says to give the public key.
2. `removeOwnConnection(meDir, identity, publicKey)` in `src/store.ts`
   writes the profile again without that line, keeping everything else and
   with a new `updated`, as `addOwnConnection` does.
3. `disconnect(meDir, identity, connectionsDir, name)` in
   `src/connections.ts` finds the connection, removes the line, then
   deletes its copy. It deletes the copy only when no connection left in
   the profile has the same `dirName`, so a copy another connection uses is
   never deleted. If deleting fails, the line is still gone, and the copy
   shows as a stray; the message says so.
4. It says: "Removed <name> from your profile and deleted its copy. Your
   profile listed this connection publicly while the line was there, and
   copies of that profile may remain. Nothing is published until you run
   `nntp2 publish`."
5. App: each connection has "Disconnect", which asks in place with the
   same words and "Disconnect" and "Cancel". `POST /api/connections/remove`
   with `{ "key" }` returns the new `Connections`. The profile and the feed
   then reload.

## Steps

1. `src/store.ts`: `removeOwnConnection`.
2. `src/connections.ts`: `disconnect` and `DISCONNECTED`, the message.
3. `src/cli.ts`: `disconnect`.
4. `app/api.ts` and `app/web/Connections.tsx`.

## Tests

1. `test/connections.test.ts`: disconnect by name and by public key
   removes the line, keeps the other lines and unknown headers, and deletes
   the copy. A name that matches nothing fails and changes nothing.
2. `test/cli.test.ts`: `disconnect` prints the message and exits 0; an
   unknown name exits 1.
3. `test/server.test.ts`: the route removes the connection and the feed no
   longer shows their posts. A missing key is a 400.

## Docs and skills

1. README: `disconnect` in the command list and "Pulling from your
   connections".
2. Commands skill, under "Connections": `disconnect` is the one place that
   deletes a copy, and only its own.

## Done when

1. As philLapsley, connected to brianKantor, `nntp2 disconnect brianKantor`
   removes the line and the copy, and the feed shows no posts of his.
2. `npm run check` passes.

## Result

Built as planned, on the branch `content-management`.

1. `src/store.ts`: `removeOwnConnection`.
2. `src/connections.ts`: `disconnect`, `DisconnectError` and
   `DISCONNECTED`. It returns whether the copy was deleted, and why not if
   deleting failed.
3. `src/cli.ts`: `disconnect`. `app/api.ts`: `POST /api/connections/remove`.
   `app/web/Connections.tsx`: "Disconnect" on each connection, asking in
   place.
4. Tests: in `test/connections.test.ts`, by name without case and by public
   key, unknown headers kept, a miss changes nothing, and a shared folder
   kept; in `test/cli.test.ts` and `test/server.test.ts`.
5. Docs: README, and the [connections skill](../../.claude/skills/connections/SKILL.md)
   rule 4. The commands skill's rule on what a command may do in the
   connections directory now names deleting a whole copy.

Differences from the plan: none.

"Done when" was run against local bare repositories: `nntp2 disconnect
brianKantor` as philLapsley removed the line and the copy, and his feed
showed only his own post.
