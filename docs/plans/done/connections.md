# Connections

## Goal

The words in the format, the code and the app say what things do. A user
is known by their public key. The people whose content you pull are your
connections, each with a type. The local copies of their repositories hold
nothing that your profile does not list.

## Design

Terms:

1. **Public key.** The 64-hex-character Ed25519 key that identifies a
   user. Replaces "userid" everywhere, in prose and in code
   (`publicKey`, `PUBLIC_KEY`).
2. **Handle.** What a user calls themselves, in their own profile.
3. **Alias.** A name you give a connection yourself. Optional.
4. **Connection.** A line in your profile saying you pull from a public
   key. Replaces "friend". "Following" goes away.
5. **Type.** What kind of connection it is. The first type is `pull`: you
   added them, and they did nothing. Other types come later.

The profile header, replacing `friend`:

```
connection: key=<public key> type=pull location=git@github.com:facetcounter/philLapsley-nntp2.git handle=philLapsley alias=phil
```

1. Fields are `name=value`, separated by single spaces. A value holds no
   spaces. Split each field at its first `=`, so a value may contain `=`.
2. `key`, `type` and `location` appear once each. `handle` and `alias` are
   optional. The handle is what their profile said when you added them.
3. A field name appears at most once. Unknown fields are kept when the
   profile is rewritten and ignored otherwise, so relationship metadata
   can be added later without a new format version.
4. `type` matches `[a-z0-9-]+`. A reader treats a type it does not know as
   `pull`.
5. A public key appears in at most one `connection` header.

The folder:

1. `my-friends/` becomes `connections/`. The setting `friends.dir` becomes
   `connections.dir`, and `NNTP2_FRIENDS_DIR` becomes
   `NNTP2_CONNECTIONS_DIR`.
2. It holds one copy for each connection in your profile, in a directory
   named by the alias, else the handle, else the first 16 characters of
   the public key. Two connections that would share a directory get a
   warning telling you to give one an alias.
3. Anything else in it is stray. The app lists strays by directory name
   only, under "Not in your profile", and shows no profile for them.

## Steps

1. `docs/format.md`: public key, the `connection` header, open question
   for connection types.
2. README: terms, workspace, trust, reader, commands, simulating users,
   the local app.
3. Code: rename in `src/keys.ts`, `src/ref.ts`, `src/item.ts`,
   `src/signed.ts`, `src/profile.ts` (`Connection`, field parsing),
   `src/config.ts`, `src/store.ts`, `src/views.ts`; `src/friends.ts`
   becomes `src/connections.ts`; then `src/cli.ts` and `app/`.
4. Config, `.gitignore`, `my-friends/.gitkeep` to `connections/.gitkeep`.
5. Tests renamed and updated, plus connection field tests.
6. Skills and the `todo/` stubs. Done plans stay as they were written.
7. Move the existing clones in `my-friends/` and in the simulated users'
   workspaces to `connections/`.

## Tests

1. A connection round-trips through `writeProfile` and `readProfile`,
   including unknown fields and `=` inside a location.
2. A profile is rejected for a connection missing `key`, `type` or
   `location`, a repeated field, a bad handle or alias, or a repeated key.
3. `listConnections` reports a stray directory as a stray with no
   profile, and two connections sharing a directory name get a warning.
4. Everything that passed before still passes under the new names.

## Docs and skills

Every skill that says userid, friend or following. The commands and app
skills describe strays.

## Done when

1. `grep -ri "userid\|friend\|follow"` finds nothing outside `docs/plans/done/`
   and `node_modules/`.
2. The app shows "Connections" and "Not in your profile".
3. `npm run check` passes.

## Result

1. Public key replaces userid in the format, the code (`publicKey`,
   `PUBLIC_KEY`) and the docs. References and item keys name the author's
   public key as `author`, matching the header.
2. `src/profile.ts` reads and writes `connection` headers through
   `parseConnection`, keeping unknown fields. `src/connections.ts` replaces
   `src/friends.ts`, with `dirName`, `listConnections` and
   `refreshConnections`, and reports strays.
3. The app's section is "Connections", with "Fetch all" and "Not in your
   profile". The routes are `/api/connections` and
   `/api/connections/refresh`.
4. Not in the plan: the planned commands are named `nntp2 connect` and
   `nntp2 disconnect`, and their stubs are `docs/plans/todo/connect.md` and
   `docs/plans/todo/disconnect.md`.
5. Not in the plan: `src/keys.ts` checks the secret's format with its own
   `SECRET` pattern, so `PUBLIC_KEY` means only a public key.
6. The copies of brianKantor and philLapsley moved from `my-friends/` to
   `connections/`. No profile lists them yet, so they show as strays.
