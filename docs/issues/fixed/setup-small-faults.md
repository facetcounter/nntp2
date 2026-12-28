# Small faults in the installer and the scripts

Level: low
Confirmed: yes

## Where

`install/`, `scripts/`.

## What happens

1. `get.sh` cannot go on from a clone whose files were never checked out.
   Every run ends with `install/install.sh: No such file or directory`.
2. `get.sh` updates the checkout around `NNTP2_DIR` when that is an empty
   folder inside one.
3. If `gh auth setup-git` fails once, the installer never runs it again.
4. A `~/.zshrc` that cannot be written ends the installer before the sign-in.
   With `ZDOTDIR` set, the line goes into a file that zsh does not read. A
   space in the path of `mise` breaks the line.
5. The installer asks for Homebrew when git, gh and mise are all there.
6. `experiment start` says "Not touching it" and then deletes the user's
   directory, when `me/` there has files and is not a repository.
7. `experiment start` with a name already in use keeps the first user's
   checkout and key.
8. `experiment reset` deletes a branch that was there before the experiment.
9. `worktree.sh` works on the repository of the directory it is run from, and
   not on its own.

## Result

Changed in `install/` and `scripts/`, with tests in `test/get.test.ts`,
`test/install.test.ts`, `test/branch.test.ts` and `test/worktree.test.ts`.

1. `get.sh` puts back the missing files, and overwrites none. If it cannot, it
   says to move the folder away.
2. `get.sh` refuses a folder that is not the top of a checkout.
3. The installer offers to set up git each time it finds that git has no
   sign-in for GitHub, unless `gh` is set to use SSH.
4. A startup file that cannot be written is left for the user to do. The line
   goes where zsh says `ZDOTDIR` is, and the path of `mise` is quoted.
5. Homebrew is asked for only when a tool is missing.
6. `experiment start` deletes a directory only if it made it.
7. `experiment start` refuses a checkout with another repository or key file.
8. `experiment start` records in `experiment.json` whether the branch was
   there, and `reset` then leaves it. An experiment from before this has no
   record, and its branch is deleted.
9. `worktree.sh` finds the repository it is in.
