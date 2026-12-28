# An image is read through a `files/` that is a link

Level: low
Confirmed: yes

## Where

`readFile` in `src/tree.ts`.

## What happens

`readFile` says that it never follows a symbolic link, which could lead out of
the repository. It checks only the last part of the path, the image itself.
When `files/` in the tree is a link to a directory somewhere else, it reads
the image from there.

What limits it:

1. The bytes must match the hash in the name of the file, so it gives out only
   a file whose hash the asker already knows.
2. `readTree` lists a `files/` that is a link as a problem, and reads nothing
   in it.

## How to see it

1. In a copy of someone's repository, replace `<their key>/files` with a link
   to a directory outside the repository that holds an image under its right
   name.
2. Call `readFile` with that name. It returns the bytes.

The builder of `untested-guards` saw this in a scratch script. No test has it.

## What should happen

`readFile` refuses when any part of the path below the repository is a link,
and a test fails without that.

## Result

`readFile` in `src/tree.ts` now refuses with "not a directory" unless the tree
of the key and its `files/` are both real directories. Two tests in
`test/tree.test.ts` put a link in place of each, to the same directory under
another name, and fail without the check.
