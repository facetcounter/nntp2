# Commands to copy do not quote paths, and go on after a failed `cd`

Level: medium
Confirmed: yes

## Where

`app/web/Profile.tsx`, lines 71, 259 and 325 at 599642f.

## What happens

When the path of `me/` has a space in it, the `cd` fails and the rest of the
block runs wherever the terminal is. The commands that remove another profile
then commit and push what is staged in that other repository. The ones that
copy a backed-up key put the secret in the wrong directory.

## How to see it

1. Have `me/` in a folder with a space in its name, with another user's
   profile in it.
2. Copy the commands from the warning, and paste them in a terminal that is in
   another repository with something staged.

## What should happen

Paths are quoted for a shell, and the commands are joined with `&&`.

## Result

The paths were quoted in 26a7747, with `shellWord` in `src/shell.ts`. What was
left is that a failed `cd` did not stop the commands after it.

1. `inTurnLines` in `src/shell.ts`, which was `updateByHand`, joins commands
   with `&&`, one on each line. Windows PowerShell has no `&&`, so there each
   command is inside an `if ($?)` after the one before it.
2. The commands that remove other profiles, clone a repository, copy a key and
   separate the two addresses use it.
3. So do two messages of the command line with the same fault: those for a
   move made on another computer, and for something published on another
   computer, in `src/own/place.ts` and `src/own/move.ts`.
4. A test in `test/commands.test.ts` runs the four blocks of the page in another
   repository, for a directory that is not there, and checks that nothing in
   that repository changes.
