# Publish to a web server with SFTP

## Goal

A user with ordinary web hosting, which is reached with SFTP, can publish
their content there as flat files, with the SSH key they have and no account
anywhere else. People read them at the address of their website.

## Design

This is one more target for [static-hosting](static-hosting.md), which has
the address, the order of an upload, pulling and the test. It waits for that
plan. A target is four functions: list, get, put and delete.

### What was decided

1. SFTP only. Plain FTP sends the password as it is, and is refused. FTPS is
   left for later.
2. The app runs the `sftp` program that macOS, Linux and Windows have. There
   is no new package.
3. It signs in with an SSH key or the key agent, and never with a password.
   No password is asked for, kept or passed on.
4. The user types the address people read. The app cannot know where a
   folder is served.

### The target

`src/targets/sftp.ts`. Its settings are with the others of the place: the
host, the port if it is not 22, the user, and the folder on the server that
the public address shows.

1. Each of the four functions runs `sftp` once, with its commands on standard
   input and `-b -`, which stops at the first command that fails. A publish
   puts many files in one run.
2. The options are fixed, and the user gives none: `BatchMode=yes`, so that
   it never asks for anything, `StrictHostKeyChecking=yes`,
   `ConnectTimeout=30`, and the port.
3. The host is a host name or an IP address and the user is letters, digits,
   `.`, `_` or `-`. Neither starts with `-`. They are checked before
   anything runs, and `--` comes before them, so that no setting can be read
   as an option.
4. Every path that is sent is made from the folder, the public key, and a
   name that `readIndex` has checked. A path is quoted for `sftp`, and one
   with a quote, a backslash, a newline or `..` in it is refused.
5. `put` sends a file to its name with `.nntp2-part` on the end and renames
   it into place, so that nobody reads half a file. Where the server will not
   rename onto a file that is there, the old one is removed first.
6. `list` runs `ls -1` on the user's folder, on `files/` and on each folder
   of an item. A name that is not one a tree can have is never deleted, and
   the publish says it is there.
7. A folder is made when it is missing, and an error that it is there is not
   an error.
8. It cannot set how long a file is kept by a cache. The server decides, and
   the README says so.

### The key of the server

The app never accepts a server's key. With a server that the user's
`known_hosts` does not have, or has with another key, `sftp` refuses, and
the message says: "Connect once yourself with `ssh <user>@<host>`, check the
key it shows with your host, and try again." A changed key says that the
server may not be the one it was.

### Setting up, the card and the test

1. "Where should your posts be kept?" gets "A web server, with SFTP", which
   asks for the host, the user, the folder and the address people read.
2. `repository init` and `repository move` take the same four.
3. "You publish with" on the card is `sftp`, the user and the host. It says
   that an SSH key signs in.
4. `repository test` gives the three checks of static-hosting. When `sftp`
   is not installed, or no key is accepted, the second check says which, and
   what to do: on Windows, how to add the OpenSSH client.

### Left out

1. FTPS, and signing in with a password.
2. Making the folder public, or the hosting itself: the user has it already.

## Steps

1. Try it by hand first, with an SFTP server in a container and with one
   real web host: a publish, an edit, a removal, a rename onto a file, and a
   server whose key is not known. Fix what fails.
2. The checks of the host, the user and a path, as plain functions.
3. `src/targets/sftp.ts`.
4. The settings, `repository init` and `repository test`.
5. The setup screen, the card and the README.

## Tests

1. The checks: a host, a user and a path that start with `-`, or hold a
   space, a quote, a newline or `..`, are each refused before anything runs.
2. The target, against a stand-in for the `sftp` program that reads the
   commands and keeps files in a folder: a publish, an edit, an image and a
   removal each arrive. A file is never at its name before it is whole.
3. A command that fails stops the run, and the next publish ends in the same
   files.
4. A name in the folder that no tree can have is left, and is reported.
5. The options are always the fixed ones, whatever the settings hold.
6. With no `sftp` program, and with a key that is refused, the test says
   which.
7. `identity.key` is never sent, and no setting can name `me/`.

## Docs and skills

1. README: a section on a web server with SFTP, and what it cannot do.
2. The [commands skill](../../../.claude/skills/commands/SKILL.md): that a
   program is run with fixed options and checked arguments.
3. `docs/plans/todo/`: a stub for FTPS.

## Done when

Brian publishes to a real web host with his SSH key and no other account,
Phil adds him with his `connection` line and sees his posts, and a post that
Brian removes is gone from the server. `npm run check` passes.

## Result

A user publishes to a folder on a web server with `repository init
files+https://<address>/ --host <h> [--port <n>] --user <u> --folder <path>`,
or "A web server, with SFTP" in the app, and signs in with their SSH key.

1. `src/targets/target.ts`: `SftpSettings`, and `sftpHost`, `sftpUser` and
   `sftpPath`, which `targetFrom` uses. `Target` has two optional members:
   `atOnce`, how many puts or deletes to start at once, and `keeps`, a stray
   that is left where it is.
2. `src/targets/sftp.ts`: the target. Puts and deletes asked for in the same
   tick go in one run, up to 20. Each run is in a folder of its own, made for
   it, and nothing else on this computer is sent.
3. `src/own/target.ts` keeps `nntp2-host`, `nntp2-port`, `nntp2-user` and
   `nntp2-folder` with `origin`. `src/own/upload.ts` uses `atOnce` and
   `keeps`, and warns of what it kept. `src/own/targettest.ts` gives the fix
   that `SftpProblem` carries. `src/destination.ts` describes the card.
4. `src/cli.ts`, `src/verbs/repository.ts`, `app/web/api.ts`,
   `app/web/SftpPlace.tsx` and one answer in `app/web/Profile.tsx`.
5. `test/sftp.test.ts` and `test/fakesftp.ts`, the stand-in. A test in
   `test/destination.test.ts` and in `app/web/Profile.test.tsx`.
6. The README, the commands skill, the site's front page and the stub
   `docs/plans/todo/ftps.md`. A fault found on the way, that the command line hides
   the warnings of a publish, is in `docs/issues/fixed/publishing-small-faults.md`.

What differs from the plan:

1. Step 1 had no container: neither Docker nor Podman was there. It ran
   against the `sshd` of macOS, as an ordinary user on `127.0.0.1`, with only
   `internal-sftp` and keys of its own, through `repository init`, `test` and
   `publish`. A publish, an edit, an image, a removal, a rename onto a file,
   a page of the site that was left, an unknown key, a changed key, a refused
   key and a missing `sftp` all did what the plan says. That server has the
   rename of OpenSSH, so the fallback for one without it is tried only with
   the stand-in.
2. A rename that fails is tried once more after the old file is removed,
   whatever the reason. The client cannot tell from `sftp` whether the server
   lacks the rename of OpenSSH.
3. A `list` gives every file it finds, as for every target, and `keeps` says
   which are left. The checks of nntp2-hosting-test list a file of their own,
   which no tree has.
4. `repository move` takes the same four, and "Move to another place" has the
   answer, since move-between-kinds was merged first. Its options are in
   `TARGET_OPTIONS` in `src/cli.ts` and `TARGET_FIELDS` in
   `src/verbs/repository.ts`, which both verbs use, and the boxes are
   `SftpFields` in `app/web/SftpPlace.tsx`, which both pages use.
5. A folder holds letters, digits, `.`, `_`, `-` and `/` only, which also
   refuses a space and a pattern such as `*` that `sftp` would expand.
6. "Done when" ran as `sftpTest` in nntp2-hosting-test, on DreamHost shared
   hosting, in place of Brian and Phil, whom other work used at the time. The
   checks of the host, setup and `repository test` passed. A post with an
   image was published and read over HTTPS with `refreshConnections` in
   place of Phil, and after its removal its file, its image and their folders
   were gone from the server and from what was read. DreamHost serves files
   for two days of cache and lists a folder to anyone, which the README says
   how to change.
