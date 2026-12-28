# Getting started

## Goal

Someone new goes from nothing to a published post by following a short list
in the README. One script installs everything nntp2 needs.

## Design

1. `install/install.sh` checks for Homebrew, then for each tool in
   `install/Brewfile`, then installs Node with mise and the npm packages.
   Node is not in the Brewfile, because `mise.toml` pins its version.
2. A tool that is already there is left alone, however it was installed.
   Only the missing ones are passed to Homebrew, so the script never
   upgrades or duplicates a tool the user chose.
3. It asks before it installs Homebrew, which runs a script from the
   internet and can need a password.
4. It does not edit shell settings or sign in to GitHub. It ends with a list
   of what is left to do, with the line or command for each.

## Steps

1. `install/Brewfile` and `install/install.sh`.
2. "Getting started" in the README.

## Tests

With stand-ins for the tools, so that nothing is installed:

1. Homebrew is asked for the missing tools alone, and the list at the end
   names what is left.
2. With every tool there, Homebrew is not asked for anything.

## Docs and skills

The README: "Getting started", "Development" and the list of files.

## Done when

`install/install.sh` ends with "Ready" on a machine that has everything, and
`npm run check` passes.

## Result

Built as planned. The tests are in `test/install.test.ts`. The script has not
been run on a machine with nothing installed, or on Linux.
