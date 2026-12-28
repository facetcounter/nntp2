# Windows

## Goal

Someone with a Windows computer installs nntp2, sets up an identity, reads,
posts and publishes, as on a Mac, with nothing more than the few commands in
the README.

## Design

### What is supported

1. Windows 10 and 11, with Git for Windows, in PowerShell or a command
   prompt. The app runs as a Windows program and not inside WSL, which would
   be one more thing to install and would keep the key and the posts in a
   separate Linux system.
2. Using nntp2: the app and every `nntp2` command.
3. Working on nntp2: `npm run check` passes. The scripts for simulated
   users, experiments, worktrees and the walkthrough need bash, and a
   developer on Windows runs those in WSL.

### Checks on every system first

Nothing here has been run on Windows. A workflow,
`.github/workflows/check.yml`, runs `npm run check` on Windows, macOS and
Linux. It comes first, and what fails on Windows is the list of what this
plan has missed. Fix those as part of this work. The tests never use the
network, and the workflow needs no secret. It ran for every pull request
until this work was merged. Now it runs only when the user starts it.

### Installing and starting

PowerShell on a Windows computer refuses to run any `.ps1` file until the
user changes a setting. That stops an install script, the line that turns
mise on in a profile, and `npm` itself, which PowerShell runs as `npm.ps1`.
A `.cmd` file does not have that limit. So:

1. `install/install.cmd` runs `install/install.ps1` with
   `powershell -NoProfile -ExecutionPolicy Bypass`, which lifts the limit
   for that one run only. Where an organization's policy still refuses, the
   message says so.
2. `install/install.ps1` does what `install/install.sh` does, with winget in
   place of Homebrew: `Git.Git`, `GitHub.cli` and `jdx.mise`, each only if
   it is missing. Then `mise trust`, `mise install` and
   `mise exec -- npm.cmd ci`. It reads `PATH` again after winget, because a
   new program is not on the `PATH` of a window that was already open. With
   no winget it names the three programs and where to get them. It explains
   GitHub and offers to sign in, as `install.sh` does. It changes no
   settings, because `start.cmd` needs none, and ends with what is left to
   do. It
   has to run in Windows PowerShell 5.1, the one that comes with Windows.
3. `start.cmd` at the root changes to its own directory and runs
   `mise exec -- node app/server.ts`. It can be double-clicked. If mise is
   not found, it says to run `install\install.cmd`, then open a new window.
4. `nntp2.cmd` at the root runs `src/cli.ts` with the arguments it was
   given. It stays in the directory the user is in, because the file of an
   `--image` is looked for there, and takes the version of Node from
   `mise.toml`.

The README's steps for Windows were then `winget install Git.Git`, a new
window, `git clone`, `install\install.cmd` and `start.cmd`. One line does all
of that now, as [one-line-install-windows](one-line-install-windows.md)
says.

### The key file

Windows ignores the mode `0600`. A new file takes the permissions of its
folder. Inside the user's own folder those are fine. In a folder such as
`C:\nntp2` they can let every account on the computer read it.

1. On Windows, `createKeyFile` makes the file empty with `wx`, runs
   `icacls <file> /reset`, then
   `icacls <file> /inheritance:r /grant:r *<SID>:F` with the user's SID from
   `whoami /user /fo csv /nh`, and only then writes the secret. A SID is the
   same in every language, and needs no quoting.
2. If `icacls` fails, delete the empty file and stop with its message. No
   secret has been written.
3. The app shows the same command, in place of `chmod 600`, to a user who
   copies a key file in by hand.

### Git

1. `quietEnv` also sets `GCM_INTERACTIVE=0`. Git for Windows comes with Git
   Credential Manager, which opens a window to ask for a sign-in, and
   `GIT_TERMINAL_PROMPT` is about the terminal only. A sign-in it has
   already saved still works.
2. `quietEnv` sets `GIT_SSH_COMMAND`, which overrides `core.sshCommand`.
   People on Windows set that to use the SSH keys Windows holds. When it is
   set, use its value with `-o BatchMode=yes` added.
3. Every run of git gets `-c core.longpaths=true`. The path of an image in a
   copy can pass 200 characters before the folder nntp2 is in is counted,
   and git on Windows stops at 260 without it.
4. Paths given to git are relative and use `/`.

### Files and folders

1. Windows refuses to rename or delete a folder while another program has a
   file in it open, and a virus scanner often does for a moment. `fs.rm` of
   a folder gets `maxRetries: 5`. The rename in `connect` goes through
   `moveDirectory` in a new `src/files.ts`, which tries again on `EPERM`,
   `EBUSY` and `EACCES` for up to a second.
2. Windows cannot make a folder called `con`, `nul`, `aux`, `prn`, `com1` to
   `com9` or `lpt1` to `lpt9`, with or without an extension, in any case, or
   one whose name ends in a dot. Each is a valid handle. `connect` refuses
   such a name and says to give an alias, on every system, because a profile
   made on a Mac may be used on Windows later. A connection already in the
   profile with such a name is a warning on that connection, on Windows
   only.
3. `resolvePath` takes `~\` as well as `~/`, on Windows only.

### Commands the app shows

1. `Status` gets `shell`: `"powershell"` or `"sh"`, from the system the
   server runs on. The browser must not guess.
2. `app/web/commands.ts` builds every command the page shows from a `shell`
   and a path, as plain functions. Paths are quoted for that shell, because
   one such as `C:\Users\Brian Kantor` is common. This fixes a path with a
   space on a Mac too. `parent` and `base` move there from `Profile.tsx`, and
   take `\` as well as `/` for PowerShell.
3. Where `src/cli.ts` says to press Ctrl-D, it says Ctrl-Z and then Enter on
   Windows.

### Text piped to a command

Windows PowerShell 5.1 turns letters outside plain English into `?` when it
pipes text to a program. The tool cannot tell, and would sign it. The README
says to use `-m`, or PowerShell 7, for such text.

### Updating from the app

The plan `update-app` restarts the app with `process.execve`, which Windows
does not have, and replaces `node_modules` while the app still runs from it,
which Windows may refuse. If it is built, it counts Windows as one more
reason it cannot update by itself, and shows `git pull --ff-only`,
`install\install.cmd` and `start.cmd`. Whichever of the two plans is built
second does this.

### Found on a real Windows computer

The first run of "Done when", on Windows 10 Home with PowerShell 5.1 and
4 cores, installed and started without getting stuck, and `icacls` showed one
account on the key file. It found these. Two are fixed already: gh's question
about an expiring token, by `--no-expiring` when gh knows it, and "Start the
app now?", which is gone, so the app starts at a terminal. A clone that
already holds an identity is the plan `existing-identity`, on every system.

1. Ctrl-C in `start.cmd` stops the app, then cmd asks "Terminate batch job
   (Y/N)?", then `pause` says "Press any key to continue". Skip `pause` when
   the code is the one Ctrl-C gives, `-1073741510`, or 58, which is what
   mise makes of it. cmd's own question cannot
   be turned off, so the line "Press Ctrl-C to stop it." says to answer Y.
2. `nntp2 --help` prints the usage on stderr and exits 2, as for a wrong
   argument. `--help`, `-h` and `help` print it on stdout and exit 0, on every
   system.
3. "A new version of nntp2 is available", in `app/web/Update.tsx`, shows on a
   checkout that is not on `main`, though the app says it updates only `main`.
   Show it only when the app could update, or when it says how to.
4. "Create a new identity" shows nothing while it works, for several seconds
   on a slow computer. It reads "Making it…" and is disabled, as "Make my
   repository" does in `Profile.tsx`.
5. npm's notice that a new npm is available comes through
   `npm.cmd ci --loglevel=error | Out-Null`, because it goes to stderr. Pass
   `--no-update-notifier`, in `install.ps1` and in `install.sh`.

## Steps

1. `check.yml`, and a `.gitattributes` for this repository:
   `* text=auto eol=lf` and `*.cmd text eol=crlf`. Bash scripts do not run
   with Windows line endings, and the tests that read `docs/` and `docs/plans/`
   split on `\n`. Ask the user to push, and read what fails on Windows.
   The first run failed about 85 tests on Windows, most of them because of
   how the tests are written, not because of nntp2. Step 1b fixes those
   before the steps below, so that each later step shows its own failures.
   Step 1b makes the suite run on Windows, in this order:
   1. `test/onechange.test.ts` hangs until the job's 30 minutes are up.
      Find why, and fix it first.
   2. Paths in the tests: `node -e` given `D:\…` as a module address
      (use `pathToFileURL`), backslashes written unescaped into a
      gitconfig or a `mise.toml`, and paths compared with `/`.
   3. Tests of bash scripts and tests whose stand-ins for programs are
      shell scripts are skipped on Windows, as "What is supported" says.
      Their own subject still runs there through the other tests.
   4. git's "fatal: no path specified" from `test/gitfaults.test.ts` and
      `test/slowclone.test.ts`.
   5. What is left: the file lists in `test/discard.test.ts` and
      `test/update.test.ts`, `test/bytes.test.ts`, a folder name with `"`
      in `test/keyincommits.test.ts`, `test/askinggit.test.ts`, and first of
      these the server test that gets 200 for `config/default.json`, which
      must be shown to be the test's fault and not a file served from
      beside `me/`.
   Failures that steps 2 to 5 name, such as `0600` and `process.execve`,
   wait for those steps.
2. "Git" and "Files and folders".
3. The key file.
4. `shell`, `commands.ts` and the message in `src/cli.ts`, then "Updating
   from the app": the update plan is built, so this plan does that part. On
   Windows, `process.execve` is missing and `execFile("npm")` cannot start
   `npm.cmd`, so the app counts Windows as a reason it cannot update by
   itself, and shows its commands.
5. `install.cmd`, `install.ps1`, `start.cmd` and `nntp2.cmd`.
6. The docs, then "Done when" on a real Windows computer.
7. What that found: "Found on a real Windows computer", and the tests that
   failed there, then "Done when" again.

## Tests

Each runs on every system unless one is named.

1. `test/git.test.ts`: `quietEnv` sets `GCM_INTERACTIVE`, keeps
   `core.sshCommand`, and adds `BatchMode`.
2. `test/connections.test.ts`: `connect` refuses each kind of name Windows
   cannot use, and takes it with an alias. `moveDirectory` tries again when
   the first rename fails, and gives up with the error.
3. `test/keyfile.test.ts`, on Windows: `icacls` lists one account for the key
   file, in a folder that everyone can read. When `icacls` fails there is no
   key file. The check for `0600` in `test/cli.test.ts` runs on the others.
4. `test/commands.test.ts`: each command, for both shells, with a space and
   with `'` in the path.
5. On Windows: a connection with a path longer than 260 characters is
   copied, fetched and deleted.
6. On Windows: `install.ps1` with stand-ins for winget, git, gh and mise
   asks winget for the missing programs alone, as `test/install.test.ts`
   checks for Homebrew. That test runs on the others.
7. On Windows: `start.cmd` and `nntp2.cmd` run from another directory, in a
   checkout with a space in its path.
8. `test/tree.test.ts` makes a symbolic link, which Windows allows only to
   an administrator or in developer mode. Skip that one test when making the
   link gives `EPERM`.

## Docs and skills

1. README: "Getting started" says Windows, with its own short list of
   commands. "Development" says which scripts need WSL. The file list gains
   the new files.
2. Commands skill: the new settings for git, `moveDirectory`, and that paths
   for git use `/`.
3. Keys-and-encryption skill, "The secret", rule 6: what does the work of
   `0600` on Windows, and that it comes before the secret is written.
4. Connections skill: the names that `connect` refuses.
5. App skill, "The front end", rule 2: commands come from
   `app/web/commands.ts`, quoted.
6. Branches-and-worktrees skill, "Pull requests": the workflow runs the
   check on three systems.

## Done when

1. The workflow passes on Windows, macOS and Linux.
2. On a Windows computer that never had nntp2, someone follows the README
   from the start, adds a connection, sees that person's posts, and
   publishes a post that a reader on a Mac sees. The workflow cannot show
   this one, because it does not install with winget, sign in or open a
   browser.

## Result

Built as planned, and the check passed on Windows, macOS and Linux. The new
files are `install/install.cmd`, `install/install.ps1`, `start.cmd`,
`nntp2.cmd`, `app/web/commands.ts` and `.github/workflows/check.yml`.

On 2026-12-21, a person installed nntp2 on a Windows 10 computer that every
part of an earlier install had been removed from. They made an identity, added
a connection, saw its posts and published a post. A Mac cloned it, and nntp2's
own code there verified the profile and the post.

Two things differ from the plan:

1. The check runs only when someone starts it on GitHub, not for every pull
   request. The user did not want it to run by itself yet.
2. One line installs nntp2 now, as
   [one-line-install-windows](one-line-install-windows.md) says.
