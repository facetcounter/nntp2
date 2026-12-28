# Split the store

## Goal

`src/store.ts` becomes a directory, `src/own/`, with one file for each part of
the user's own content. Someone changing how a post is written or published
opens one short file. Nothing a user can see changes.

The file is about 800 lines and does seven jobs. Three more plans,
[git-hosts](../ready/git-hosts.md), [private-posts](private-posts.md) and the one for
`index.json`, each change it. They are easier to write and to review after
this, though none has to wait.

## Design

### The name

`src/own/` holds the code that reads and writes the user's own content, and
its functions are named that way already: `ownStatus`, `writeOwnItem`,
`readOwnProfile`. "Store" says nothing about whose content it is, and in an
app with a React front end it sounds like state in the browser.

It is not `src/me/`. `me/` is the directory with the user's content and their
private key, and two directories by that name would be mixed up.

### The files

| File | What it holds |
|------|---------------|
| `keyfile.ts` | `createKeyFile`, `loadKeyFile`, `ignoreKeyFile`, `checkKeyIgnored`, and `inside` |
| `bytes.ts` | `keepOwnBytes`, `keepBytesOf` |
| `profile.ts` | `profilePath`, `readOwnProfile`, `writeOwnProfile`, `updateOwnProfile`, `addOwnConnection`, `removeOwnConnection` |
| `repository.ts` | `initRepository`, `claimDir`, `ownStatus`, and the checks they use |
| `items.ts` | `writeOwnItem`, `writeOwnPost`, `editOwnItem`, `removeOwnItem`, `removeOwnVersion`, `react`, `unreact`, `edited`, `REMOVED` |
| `upgrade.ts` | `upgradeOwn`, `UpgradeError` |
| `publish.ts` | `publishState`, `publish`, `PublishError`, and what describes a change |

1. `exists` and `isMissing` go in `src/files.ts`. `src/connections.ts` keeps
   its own `exists`. That one gives false for any error, so that one
   connection's problem never stops the rest, and this one throws when the
   error is not that the file is missing.
2. A type goes with the function that takes or returns it. `PublishState`,
   `Stage` and `Status` come from `src/views.ts`, with no second export.
3. Each file imports only from those above it, in this order: `keyfile`,
   `bytes`, `profile`, then `repository`, `items`, `upgrade` and `publish`,
   which do not import each other. There is no loop.
4. There is no `index.ts` and no `src/store.ts` that passes everything on.
   Whoever needs a function imports the file it is in, so the imports say
   what a file depends on.

### One way to change the profile

`updateOwnProfile`, `addOwnConnection` and `removeOwnConnection` each read the
profile, change one part, pass on the rest by name, and sign. A new field in
the profile has to be added in all three, and one that is forgotten is lost
when the user adds a connection. `changeProfile`, in `profile.ts` and not
exported, does those steps once and takes a function that makes the change.

## Steps

Each step is a commit, and `npm run check` passes after each.

1. Move the code into `src/own/` and `src/files.ts`, with no change but
   `import` and `export`. Change the files that import it, and delete
   `src/store.ts`.
2. Split `test/store.test.ts` the same way: `test/items.test.ts` and
   `test/publish.test.ts`, with a test of the status in
   `test/repository.test.ts` if there is one.
3. Add `changeProfile` and use it in the three.
4. The documents.

Merge open branches that change `src/store.ts` first. Git follows a file that
is renamed whole, and not one that is cut in seven.

## Tests

1. In step 1 no test changes except its imports. That is what shows that
   nothing moved by mistake.
2. `git diff --color-moved` on step 1 shows no line of code as new, apart from
   imports, exports and the comment at the top of each file.
3. In step 3, a profile with a header and a connection field that the code
   does not know keeps both after each of the three changes. Add what
   `test/` does not check yet before the change.

## Docs and skills

1. The file list in the README.
2. "Where code goes" in the
   [commands skill](../../../.claude/skills/commands/SKILL.md), with the table
   above in short and the order of imports, its `description`, and the other
   places that name the file.
3. The [keys-and-encryption](../../../.claude/skills/keys-and-encryption/SKILL.md)
   and [verbs](../../../.claude/skills/verbs/SKILL.md) skills, and the table in
   `.claude/skills/README.md`, where they name it.
4. Every plan in `ready/` and `todo/` that names `src/store.ts`. Plans in
   `done/` stay as they are.

## Done when

`grep -rn "store\.ts" src app scripts test site README.md .claude` finds
nothing, no file in `src/own/` is over about 250 lines, and `npm run check`
passes.

## Result

Built as planned, in `src/own/` and `src/files.ts`.

What differs from the plan:

1. `files`, which lists the images in a test user's tree, moved from
   `test/store.test.ts` to `test/helpers.ts`, because the tests of items and
   of publishing both use it.
2. `changeProfile` passes on the whole profile rather than each part by name,
   so a new field needs no change there. `test/profile.test.ts` checks the
   three functions that use it, and passed before they did.
3. The [structure skill](../../../.claude/skills/structure/SKILL.md) named
   `src/store.ts` too, for `upgradeOwn`.
