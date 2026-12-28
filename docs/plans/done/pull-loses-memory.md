# Get what another computer published, and lose nothing of the memory

## Goal

Someone who uses nntp2 on two computers publishes from either, and runs no git
command to bring the other up to date. A publish or a move that finds something
at the host that is not here gets it first. Nothing that the private memory
gained since the last publish is lost by that.

It fixes [pull-loses-memory](../../issues/fixed/pull-loses-memory.md).

## Design

The user decided two things on 2026-12-28:

1. Of the two memories, the one with the later `saved` is kept whole. Nothing is
   merged part by part.
2. A publish and a move get what is there by themselves. There is no verb for
   it, and no button.

What a publish does is under "When you published from another computer" in the
[README](../../../README.md), where it describes `repository publish`, and what
it means for the memory under [Private memory](../../../README.md#private-memory).

What the README does not say:

1. No pull, merge or rebase is run. The memory differs from what is committed
   after any fetch, and git refuses each of them over such a file. `take` in
   `src/own/host.ts` does it with what a publish already had: it compares the
   commit that both computers share with what each has now, writes each file
   that only the other computer changed, and puts one commit after theirs in
   place of those that were not sent, with `replaceCommits`.
2. A file that both changed stays as it is here. The index and the memory are
   not such files: the next publish makes the index anew, and the memory goes
   by `saved`.
3. The files are written before the branch moves. If it is cut short between
   the two, the files that came are changes of this computer that are the same
   as on the host, and the next try ends the same. In the other order, what
   the other computer published would look like something that this one
   removed, and the next publish would remove it for everyone.
4. A publish seals the memory anew, with a new `saved`, before it can know that
   the push is refused. That alone must not make it the later one. So the time
   that it had before is kept while the publish has not arrived, and the
   memory here counts by that.
5. When the two share no commit, nothing is put together, and the publish is
   refused: the address may be someone else's.
6. A host that takes files one by one is left as it was.

## Steps

1. `commonBase` in `src/git.ts`.
2. `keepLaterMemory` and `memoryArrived` in `src/own/memory.ts`, and take out
   `pullCommands` and `PULL_LOSES`.
3. `take`, `getPublished` and `Got` in `src/own/host.ts`. `afterSent` takes what
   is new in place of refusing with `BEHIND`.
4. `publishNow` runs once more when a push is refused because the host is
   ahead, warns of each file that both changed, and accepts the state that the
   user was shown before the newest commit moved.
5. `moveRepository` calls `getPublished` when the old place has something
   that is not here, and refuses only when it is still missing after that.
6. The messages in `src/own/place.ts`, `src/own/move.ts` and
   `src/troubleshoot.ts` say to publish, and give no git command that gets
   anything.

## Tests

1. A publish with something that waits gets a post that another computer
   published, sends both, and keeps the memory here when it was saved later,
   also on a computer that never committed a memory.
2. The memory that another computer published later is taken whole, though the
   publish here sealed its own anew first.
3. A file that both changed stays as it is here, and the publish says so.
4. A commit that did not arrive goes after what another computer published,
   whether or not it arrived meanwhile.
5. A move gets what is missing and leaves nothing behind.
6. The computer that did not move publishes after the commands it is given.
7. `repository test` has a note, and no problem, when the host is ahead.

## Docs and skills

The README under `repository publish` and "Private memory". The skills
`commands`, `private-memory` and `moving`.

## Done when

`nntp2 repository publish` on a computer that is behind publishes, with both
computers' posts at the host, and `npm run check` passes.

## Result

Built as planned, in `src/git.ts`, `src/own/host.ts`, `src/own/memory.ts`,
`src/own/publish.ts`, `src/own/discard.ts`, `src/own/move.ts`,
`src/own/place.ts`, `src/troubleshoot.ts` and
`src/verbs/repository.ts`, with tests in `test/memory.test.ts`,
`test/publish.test.ts`, `test/notarrived.test.ts`, `test/moverepository.test.ts`,
`test/destination.test.ts`, `test/discard.test.ts` and `test/keyincommits.test.ts`.

What to know:

1. The time that the memory had before a publish sealed it is kept only while
   the app or the command runs. After a publish whose push failed and a
   restart, the memory here counts by the time of that publish.
2. `repository discard` on a computer that is behind gets what is there too,
   and goes back to that, and not to what this computer published before it.
3. `authorOf` moved from `src/own/publish.ts` to `src/own/host.ts`, because the
   commit that `take` makes is by the same author.
4. A static host is left for
   [get-published-static](../todo/get-published-static.md).
