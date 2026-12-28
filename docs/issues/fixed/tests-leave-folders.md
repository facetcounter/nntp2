# The tests leave their folders behind

Level: low
Confirmed: yes

## Where

`tempDir` in `test/helpers.ts`, which nearly every test uses, and the tests
that call `mkdtempSync` themselves: `test/cli.test.ts`, `test/config.test.ts`,
`test/get.test.ts` and `test/install.test.ts`.

## What happens

Each run leaves hundreds of folders named `nntp2-*` in the system's temporary
folder, with test keys, repositories and content in them. Nothing deletes
them. One day of testing on Windows left 3,305 of them, 144 MB. A Mac that is
used to work on nntp2 had 21,791.

## How to see it

Count the `nntp2-*` folders in `os.tmpdir()`, run
`node --experimental-test-module-mocks --test test/tree.test.ts`, and count
again.

## What should happen

1. A test file leaves no folder behind when it ends, whether its tests pass or
   fail, on Windows, macOS and Linux.
2. Only a folder that the same process made is deleted. Another checkout can
   run its tests at the same time.
3. Deleting follows no link out of a folder. `ownCode` in `test/helpers.ts`
   links to the real `node_modules`, with a junction on Windows.
4. A folder that Windows will not delete, because a program still has a file
   in it open, does not make a test fail.

## Result

`tempDir` in `test/helpers.ts` remembers each folder it makes, and the process
deletes them when it ends, whether its tests pass or fail. That includes one
that a test renamed, such as to `<folder>-gone`. Deleting takes away a link and
not what it points at, and a folder that cannot be deleted is left without an
error. `test/cli.test.ts` and `test/config.test.ts` now use
`tempDir`. `test/get.test.ts` and `test/install.test.ts` already deleted their
own folders, so they are as they were. `test/tree.test.ts` left 16 folders
before, and leaves none now. Tests are in `test/helpers.test.ts`.

A process that is killed still leaves its folders, because nothing of it runs
then. The folders from before this fix are not deleted by it.
