# Four tests fail on Windows

Level: low
Confirmed: yes

## Where

`test/dates.test.ts` and `test/getwindows.test.ts`.

## What happens

Four tests fail on Windows only. Run 52165053749 of the Check workflow, on
commit b804bde, showed them on 2026-12-27. It passed on macOS and Linux.

1. `test/dates.test.ts:285` compares the files in the user's tree with a list
   in which the path of the new version is joined with `/`. On Windows the path
   has a backslash there.
2. `test/getwindows.test.ts` expects an empty home folder in three places, and
   finds a folder named `AppData` in it each time:
   1. Line 158, in "with no git, it installs it and goes on in the same window".
   2. Line 168, in "with no network it says so, and leaves no folder behind".
   3. Line 175, in "a download that was cut short runs nothing".

The log does not say what makes the `AppData` folder.

The Check workflow starts only by hand, and the last one on `main` was on
2026-12-21. These tests were added after the commit that it ran on, so nobody
saw them fail. The branch of that run, `private-images`, does not change either
file.

## How to see it

Start the Check workflow from the Actions page on GitHub, and read the job for
Windows. Or run both files on a Windows computer.

## What should happen

All four pass on Windows, and still fail when what they check is wrong.
