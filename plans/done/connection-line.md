# Connection line in the app

## Goal

A user shares their connection as the `connection` line itself, as it
stands in a profile, not as a command. Someone adds them by pasting that
one line, or by filling in the location, alias and public key.

## Design

The line is under "Connections" in the [format](../../docs/format.md).

1. "Add me as a connection" shows and copies
   `connection: key=… type=pull location=… handle=…`.
2. "Add connection" has a box for the line and one each for the location,
   alias and public key. The line is the only state. The other boxes read
   its fields and write back into it, so they cannot disagree.
3. A line can be incomplete while someone types. What is wrong with it is
   shown under it, and stops the button.
4. The API is unchanged. The server takes the handle from the profile it
   verifies, never from the line.

## Steps

1. Read, change and check a line in `src/connectionline.ts`.
2. Use it in `app/web/App.tsx` and `app/web/Connections.tsx`.

## Tests

1. The line is byte for byte the one `writeProfile` writes.
2. Changing one field keeps the others, including unknown ones.
3. Each kind of malformed line says what is wrong.
4. The server serves the front end's imports and no other file beside
   `me/`.

## Docs and skills

README, the walkthrough, and the app skill.

## Done when

Pasting one user's line into another's "Add connection" adds them, and
`npm run check` passes.

## Result

Built as planned, on the branch `content-management`. The files are
`src/connectionline.ts`, `src/profile.ts`, `app/web/App.tsx`,
`app/web/Connections.tsx`, `app/web/style.css`,
`test/connectionline.test.ts` and `test/server.test.ts`.

Only the location, alias and key are sent. A type other than `pull`, or a
field the code does not know, shows in the line but is not saved.

Two things came out of the work and are part of it:

1. `app/server.ts` served every file in the repository. The key file was
   refused only because of its name. It now serves `app/web`, `src` and
   `node_modules`.
2. A stray in `connections/` made "Add connection" fail. The directory is
   a cache, so `connect` replaces a stray in its way and a fetch deletes
   the rest.
