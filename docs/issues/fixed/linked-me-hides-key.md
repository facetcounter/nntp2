# A key under a linked directory counts as outside `me/`

Level: low
Confirmed: yes

## Where

`inside` in `src/own/keyfile.ts`.

## What happens

The check compares paths as text. If `me.dir` goes through a symbolic link and
`identity.keyFile` is the real path inside it, the key counts as outside. The
app says that git ignores it, and no `.gitignore` is written. A publish does
not send the key, but `git add -A` by the user would.

## How to see it

1. Make a link to the directory that holds `me/`.
2. Set `me.dir` through the link, and `identity.keyFile` to the real path.
3. Create an identity. `git status` shows `identity.key` as untracked.

## What should happen

Both paths are made real before they are compared.

## Result

`keyPathIn` in `src/own/keyfile.ts` takes the place of `inside`. It follows
every symbolic link in both paths, and gives the path of the key file in the
content repository, which every check there now uses. A key file that is itself
a link counts as inside when the link or the key is.

`discard` in `src/own/discard.ts` compared the same two paths as text, and that
was worse than what is described above. With the key file in `<public key>/`,
no line for it in `.gitignore` and a link in one of the paths, it deleted the
key file. It now asks `keyPathIn` too.

Tests are in `test/keyfile.test.ts` and `test/discard.test.ts`.
