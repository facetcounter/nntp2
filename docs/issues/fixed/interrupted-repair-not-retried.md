# A repair of `me/` that is stopped is never tried again

Level: medium
Confirmed: yes

## Where

`keepOwnBytes` in `src/own/bytes.ts`; `keepBytes` in `src/git.ts`.

## What happens

`keepBytes` writes its line in git's attributes first, and later takes the
line as proof that the files were repaired. If it stops in between, files
whose line endings git changed keep failing verification. The content is safe
in git.

## How to see it

1. Clone with `core.autocrlf=true`, and copy the key in.
2. Have `.git/index.lock` there during the first command that changes
   something, and then remove it.
3. Every later command fails at the profile.

## What should happen

The repair runs until it has finished once.

## Result

`keepBytes` in `src/git.ts` can be given a file to write before it changes
anything, and while that file is there it does its work again. `keepOwnBytes`
in `src/own/bytes.ts` gives it `nntp2-repairing`, in git's own directory for
`me/`, and deletes it when every file is repaired. The tests are in
`test/bytes.test.ts`: one stops the repair before git reads the files again,
and one before the first file is put back.

A `me/` whose repair was stopped by an older nntp2 has no such file, so it is
not repaired by itself. Delete this line from `.git/info/attributes` in `me/`,
and the next command that changes something repairs it:

```
* -text -filter -ident -working-tree-encoding
```
