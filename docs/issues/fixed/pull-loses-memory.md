# Getting what another computer published loses what the memory gained

Level: medium
Confirmed: yes
Plan: pull-loses-memory

## Where

`pullCommands` in `src/own/memory.ts`, and the three places that show what it
gives: `src/own/move.ts`, `src/own/place.ts` and `src/troubleshoot.ts`. `BEHIND`
in `src/own/host.ts` says to use git and names no command.

## What happens

1. A fetch that brought something, or a new preference, changes
   `private-memory.txt` and commits nothing. `git pull --rebase` is refused
   while it differs from what is committed. So the commands put the committed
   file back first, and what the memory gained since the last publish is lost:
   preferences, groups that the user stopped reading, and the times of fetches.
   The text beside the commands says so.
2. On a computer that never published a memory there is no committed one, and
   the commands delete the file. That loses all of it, with the stopped groups
   that were moved into it.
3. When both computers have a publish that the other lacks, the rebase stops on
   a conflict in `private-memory.txt`, and in `index.json`. The memory is
   encrypted, so nobody can merge it by hand. `BEHIND` leads there too. `git pull
   --rebase -X theirs` gets past both files, and keeps the memory of the computer
   it runs on.

## How to see it

1. Clone a content repository a second time, as another computer.
2. Publish a post from the clone. In the first one, run `nntp2 memory set
   preferences '{"look":"dark"}'`, then `nntp2 repository test`, and the
   commands that it gives. `nntp2 memory show` no longer has the look.
3. For the conflict, commit a publish on both with no pull between, and run the
   commands on the one whose push was refused.

## What should happen

nntp2 gets what is there itself, with no git commands for the user, and loses
nothing of the memory. Two ways, and which is right is not decided:

1. It keeps the memory with the later `saved`, and writes that one again. It is
   simple, and loses what only the other computer had.
2. It opens both and merges them part by part, such as the groups stopped on
   either, and the later time for each connection. A part that it does not know
   cannot be merged, so there one still has to win.

Either way, a pull can also bring a memory that someone at the host put back.
[signed-index](../../plans/todo/signed-index.md) is about
telling that.

Both have to work when both computers published. nntp2 then makes the index and
the memory anew after the rebase, in place of stopping on them.

## Result

A publish and a move now get what another computer published, and no message
gives git commands for it. Of the two ways, the first was chosen: the memory
with the later `saved` is kept whole. [The plan](../../plans/done/pull-loses-memory.md)
has what was built. A host that takes files one by one is left as it was, in
[get-published-static](../../plans/todo/get-published-static.md).
