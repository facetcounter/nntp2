# Install with one line

## Goal

Someone new pastes one line into a terminal and ends up with nntp2 running.
They do not have to know what a clone is, choose a folder, or paste anything
twice.

## Design

1. `install/get.sh` gets the code and then runs `install/install.sh`, which
   already installs the tools, signs in to GitHub and starts the app. The new
   script does only what has to happen before there is a checkout.
2. The line is `bash -c "$(curl -fsSL <address>)"` and not `curl … | bash`.
   With a pipe, the script is standard input, and `install.sh` could not ask
   anything. The address is the file on `main` at GitHub, so there is nothing
   more to host.
3. The code goes in `~/nntp2`, or in `NNTP2_DIR`. A folder that is there and is
   not nntp2 is refused and not touched.
4. Run again, it moves `main` forward with `git pull --ff-only`. It never
   merges, resets or switches branch. If that cannot be done, it says so and
   goes on with the code that is there.
5. A Mac with no developer tools has a `git` that only opens a window. The
   script looks for the tools first, asks for them, and waits until they are
   there.
6. It is a clone, so [update-app](update-app.md) works for whoever
   installs this way.

## Steps

1. `install/get.sh`, and `test/get.test.ts`.
2. `install/install.sh` gives its own full path when it says to run it again,
   because the user may never have been in its directory.
3. "Getting started" in the README.

## Tests

With a repository on the same disk in place of GitHub: a first install, another
folder, a second run with newer code, a checkout that cannot move forward, a
folder that is something else, no `git`, and a download cut short.

## Docs and skills

The README: "Getting started" and the list of files.

## Done when

The line in the README installs and starts nntp2 on a Mac that has never had
it, and `npm run check` passes.

## Not in this plan

Windows, which is in [windows](windows.md), and an app to download
and open with no terminal.

## Result

Built as planned: `install/get.sh`, `test/get.test.ts`, and the changes to
`install/install.sh` and the README.

It was run against GitHub on a Mac that has the tools already, with no terminal
to ask at. Two things have not been tried: a Mac with no developer tools, where
the script waits for them, and the address in the README, which answers only
once this is on `main`.
