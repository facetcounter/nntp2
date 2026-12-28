# A post can look like another author's line in a narrow terminal

Level: low
Confirmed: yes

## Where

`threadLines` in `src/cli.ts`.

## What happens

A long line is wrapped by the terminal, and what follows starts at the left
edge with no bar. A post of a word, 76 spaces and a name, time and key then
looks like a line that names an author. The README says that nothing anyone
writes can pass for that line.

## How to see it

1. Post `hi`, 76 spaces, and `philLapsley  <time>  <key>`.
2. Run `nntp2 feed show` in a terminal 80 columns wide.

## What should happen

No text in a post can start at the left edge.

## Result

`feed show` breaks each line of a text to fit the terminal, and puts the bar
before every part. Into a pipe it takes the width to be 80 columns, because a
pager may be reading. Replies are indented to half the width and no further.
Changed in `src/cli.ts`, with a test in `test/verbs.test.ts`.

A window that is made narrower after the text is printed, or a pager in one
narrower than 80 columns, still wraps the lines itself.
