# Fetch deletes `me/` when the connections directory contains it

Level: high
Confirmed: yes

## Where

`refreshConnections` in `src/connections.ts`; `src/config.ts`.

## What happens

A fetch deletes everything in `connections.dir` that is not a connection's
copy. Nothing checks that the directory does not contain `me/`, the key file
or the code. An empty value means the root of the code repository, although
for `branch` it means the default.

## How to see it

1. In a throwaway clone with an identity, set `connections.dir` to `""` in
   `config/local.json`.
2. Run `nntp2 connection pull`. It exits with 0.
3. `src/`, `node_modules/` and `me/identity.key` are gone.

## What should happen

The setting is refused when the directory is, or contains, `me/`, the key file
or the code repository.

## Result

`src/config.ts` refuses `connections.dir` when it is, or contains, `me.dir`,
the key file or the code repository, also through a symbolic link. An empty
value is the code repository, so it is refused. It also refuses a directory
inside `me.dir`, or inside the code repository unless it is the default,
`connections`: a fetch into `src` or `me/<public key>` would empty it. Like a
bad `branch`, it stops every command, the app and the scripts before they do
anything. Tests are in `test/config.test.ts`.
