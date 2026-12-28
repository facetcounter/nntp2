# Guards that can be removed with no test failing

Level: medium
Confirmed: yes

## Where

See the list.

## What happens

Each of these was removed or broken, and the tests still passed.

1. `isDirectory()` for `files/`, and `isFile()` in `readFile`, in
   `src/tree.ts`.
2. The question before Homebrew is installed, and the check that its download
   worked, `install/install.sh`.

## How to see it

1. Break one, and run `npm test`.

## What should happen

Each has a test that fails without it.

## Result

Each guard was taken out by itself, and a test failed each time. Only tests
changed.

1. `test/tree.test.ts`: a `files/` that is a file, or a link to a directory,
   is a problem, and nothing in it is listed. `readFile` refuses a link to an
   image, even one with the right bytes.
2. `test/install.test.ts`: Homebrew is downloaded only after a yes, and never
   with nobody to ask. A download that fails part of the way is not run. The
   tests have a stand-in for `curl`, so that no test can run the real
   installer of Homebrew when a guard is broken.
