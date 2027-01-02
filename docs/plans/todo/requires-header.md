# What a file requires of its reader

Let a file say by name what a reader has to support to read it, so that an
nntp2 which lacks something tells its user to update, and does not pass over
the file or call it broken. Today a reader skips a header, a field or a `type`
it does not know and says nothing, and the one signal it has, a newer `nntp2`
number, is for a change that an older reader would misread. A file at a path
it does not know fails with "the format has no file by this name", which reads
as a fault of the author.

The header and the message to update wait for nothing. The skull in 5 below is
the mark of [violations](violations.md). Until that is built, the same case
hides the author with a sentence and no mark.

## Decided

The user said these on 2027-01-01.

1. A file that uses something an older reader would miss has a header
   `requires` with its name. The file that uses it has the header: there is no
   total for an author, and nothing in the profile.
2. Each reader has a list of the names it supports. The list is in the reader
   and is never published, so it does not show which version someone runs.
3. When a file of an author requires a name that the reader does not support,
   nothing of that author shows until it does. One file is enough. This is as
   much as a skull hides, so the two differ only in what is said.
4. The reader checks the signature first, as it does for a newer `nntp2`
   number, so a forged file cannot hide an author.
5. What the reader says depends on whether a newer nntp2 is known, which the
   app already looks for when it opens and with each fetch:

   | The reader                                | The name      | It says                                        |
   |-------------------------------------------|---------------|------------------------------------------------|
   | knows of a newer nntp2                    | either        | to update nntp2 to read this author            |
   | has the latest release                    | marked alpha  | "alpha" beside their name: they use something that is only in the alpha of nntp2 |
   | has the latest release                    | not marked    | 💀 beside their name, with the name required   |
   | has the latest alpha                      | either        | 💀 beside their name, with the name required   |
   | has no answer about a newer one           | either        | that it cannot tell, with "Check for updates", and no mark |

6. A writer on alpha marks a name that is not released yet as alpha, as in
   `requires: thing (alpha)`. The reader then needs to know nothing of what
   alpha supports.
7. A name marked alpha is another name than the same one unmarked. What it
   names can change before it is released, and a release reader must not read
   a file in the alpha shape as the released one. A release that kept the
   shape supports both names.
8. The mark "alpha" excuses nothing on alpha. Someone who writes it on a name
   that nobody supports shows as alpha to readers on the release, who cannot
   know better, and with a skull to readers on alpha.
9. The sentence for the alpha mark does not tell the reader to change to
   alpha and has no link, so that a made-up name cannot lead people there.
10. A name is lowercase letters, digits and hyphens, and short. The reader
    shows it in a sentence, so it must not be able to hold words. A `requires`
    that breaks this is a broken rule like any other, and gets the skull.
11. One post that uses something from alpha hides all of its author from
    everyone on the release. That is accepted. The notes for alpha say so.
12. The mark goes by itself. After an update the reader checks again, and an
    author whose names it now supports is back without doing anything.
    Nothing is stored, as for the skull.
13. A signed file at a path the reader does not know, with no `requires`, is
    ignored and nothing is said. Such a file is for its author alone, as the
    private memory is. With a `requires`, it is treated as 3 to 5 say. One
    that its author did not sign is still a fault.
14. The `nntp2` number stays for a change to what every reader relies on,
    which "Changing the format" in [the format](../../format.md) lists.
    Anything else that a reader must not miss uses `requires`.

## What it cannot do

Versions 1.0.x are released and ignore the header, as they ignore any header
they do not know. It tells only readers from the release that has it. That is
the reason to build it before something needs it.

## Open questions

1. How the header is written: one name on each line or several on one, how
   alpha is marked, and the longest name.
2. Whether the first release has any name at all. Everything in the format
   today is read by every reader that has this work, so the list may start
   empty.
3. Where a private item has the header: outside, where everyone sees which
   names it uses, or inside, where only those who can open it find out that
   they cannot read it.
4. Whether `index.json` can require a name, since it has fields and no
   headers.
5. Whether a command looks for a newer nntp2. The README says only that the
   app does. A command that fetches would otherwise always have no answer.
6. What "the latest" is in a checkout that was cloned from somewhere else, or
   has changes of its own.
7. What a user is told when their own file requires a name that their nntp2
   does not support, after they went back to an older version.
8. How the rule for the skull gets its name from the gate in
   [sanitizers](sanitizers.md).
9. Whether a reader also says that a newer nntp2 exists when nothing it reads
   requires anything new. That was left out, and could be added by itself.
