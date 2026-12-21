# Install with one line on Windows

## Goal

Someone new on Windows pastes one line into PowerShell and ends up with nntp2
running, as they do on a Mac or Linux. They do not have to install git first,
open a second window or know what a clone is.

## Design

1. `install/get.ps1` does what `install/get.sh` does, as
   [one-line-install](one-line-install.md) says: the same folder, `NNTP2_DIR`,
   the refusal of a folder that is something else, and the update that only
   moves `main` forward. Then it runs `install/install.cmd`.
2. The line is `irm <address> | iex`. The refusal of `.ps1` files on Windows
   is about files, and this is text, so no setting is changed. The keyboard is
   still free, so `install.ps1` can ask its questions.
3. It runs inside the window it is pasted into. It never says `exit`, which
   would close that window before anyone read the reason. Everything is in one
   block, so a download cut short is an error and runs nothing.
4. It installs git with winget when git is missing, and reads `PATH` again, so
   that no new window is needed. With no winget it says where to get git.

## Steps

1. `install/get.ps1`, and `test/getwindows.test.ts`.
2. "On Windows" in the README, and the install steps on the site.

## Tests

On Windows, with a repository on the same disk in place of GitHub: what
`test/get.test.ts` checks, a missing git with and without winget, no network,
and that the window stays open each time. On every system: the script is plain
ASCII and has no `exit`, and the README, the site and the script give the same
line.

## Docs and skills

The README: "On Windows" and the list of files. The site: "Install it".

## Done when

The line in the README installs and starts nntp2 on a Windows computer that has
no git, and the check passes on Windows.

## Result

Built as planned: `install/get.ps1`, `test/getwindows.test.ts`, and the changes
to the README and the site.

On 2026-12-21 a person installed nntp2 with it on a Windows 10 computer that had
no git, and it went through without a problem. The tests that run the script
need Windows, and had not run when this was written, because the check runs
only when someone starts it.
