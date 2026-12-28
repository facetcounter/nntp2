# First setup

## Goal

Someone who has never used a terminal, Homebrew or GitHub gets from nothing to
a first post. The installer explains and does each step, the app makes the
repository on GitHub, and nobody has to wonder whether a handle, a repository
and a GitHub account need the same name.

## Design

### Making the repository

1. A new verb, `repository create`, takes `name`. It makes a public, empty
   repository by that name in the user's GitHub account, unless it is there,
   then clones it as `repository init` does. It gives the `Status`, and
   `created`: whether it had to be made.
2. It is a verb of its own and not a part of `repository init`, because it
   makes something public on another computer. That should be asked for by
   name.
3. It asks GitHub through `gh`, in a new `src/github.ts`. `gh` holds the
   sign-in, so the tools never see a password, and the installer has it
   already. The token in `.env` is for git, and may be limited to one
   repository, so it is not used here.
4. It checks everything it can before it makes anything: that `me/` is free,
   that the user is signed in, and that the `branch` setting does not need
   something published first. It refuses a private repository.
5. `repository init` stays, for any other git host.

### The names

1. The app asks for the handle first, says what the repository will be called,
   and says that the two need not match.
2. When the profile is made, the handle is filled in from the repository's
   name. Nothing else ever reads one from the other.
3. The README has a table of the four names: the GitHub account, the handle,
   the repository and the public key.

### The installer

1. It says what Homebrew and GitHub are, in a sentence or two, before it asks
   about them.
2. It offers to do what it used to list: add the lines to the shell's startup
   file, sign in to GitHub, for git as well as for `gh`, and start the app. It
   asks before each, and adds no line twice.
3. With no terminal to ask at, it does none of these and lists them.

## Steps

1. `src/github.ts`, `repository create`, its command and its route.
2. The first setup screen, and the handle filled in on the third.
3. `install/install.sh`.
4. The documents.

## Tests

1. `test/verbs.test.ts`, with a stand-in for `gh`: a repository is made and
   cloned; one that is there is used; and nothing is made when `me/` is not
   free, nobody is signed in, or the branch setting forbids it.
2. `app/web/Profile.test.tsx`: the first screen, and the handle filled in.
3. `test/install.test.ts`, at a terminal of its own: yes to everything, no to
   everything, a sign-in that fails, and a second run.

## Docs and skills

README, `docs/format.md`, `docs/walkthrough.md`, `site/verbs.ts`, and the
commands and app skills.

## Done when

A new user runs the script, types a handle and publishes, without opening
github.com except to sign in, and `npm run check` passes.

## Result

Built as planned. The setup was run in Chrome with a stand-in for `gh`, and
the installer with stand-ins for every tool. Two things have not been tried:
making a real repository on GitHub, and the installer on a computer with
nothing installed.

A failed push whose reason is that git is not signed in to GitHub now says
which commands sign it in. Being signed in to `gh` alone is not enough.
