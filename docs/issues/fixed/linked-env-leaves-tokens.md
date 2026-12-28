# A linked `.env` can leave its tokens where git takes them

Level: low
Confirmed: yes

## Where

`replacePrivately` in `src/dotenv.ts`.

## What happens

When `.env` is a symbolic link, its new text is written beside the file it leads
to, such as in `secrets.new` beside `secrets`. The `.gitignore` of nntp2 does not
cover that folder. If the folder is in a repository, such as one for dotfiles,
and nntp2 is killed between the write and the rename, the file stays there with
every token in it, and `git add .` takes it. The next `sign-in set` removes it.

## How to see it

1. Make `.env` a symbolic link to `secrets` in another repository, which
   ignores `secrets`.
2. Kill `nntp2 sign-in set` just before the rename.
3. `git add .` in that repository adds `secrets.new`.

## What should happen

A program that is stopped leaves no file with a token where git could take it,
wherever `.env` leads.

## Result

`replacePrivately` writes the new text in a folder beside the file,
`<file>.nntp2-new/`, whose own `.gitignore` ignores everything in it, itself
included. That holds in any repository, without asking git or changing a file of
the user's. The folder is beside the file so that the rename stays on one disk,
and so whole or not at all. The folder and the file in it are the user's alone.

The name has `nntp2` in it because a folder left there is removed with what is
in it, and `secrets.new` could be the user's own.

The lock, such as `secrets.lock`, stays beside the file, so that two links to
one file wait for each other. A program that is killed can leave SQLite's
`secrets.lock-journal` there too. `git add .` can take both, and neither ever
holds anything from `.env`.

A test in `test/dotenv.test.ts` kills a program before the rename, and then runs
`git add .`.
