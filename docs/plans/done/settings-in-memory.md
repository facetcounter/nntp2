# Keep when to publish in the private memory

## Goal

When what you write is published, and the largest image in a private post, are
the same on every computer you use nntp2 on. You choose them once. Until now
each computer had its own choice.

It is built on a branch of its own, after the one that added
[fetch-on-a-timer](../done/fetch-on-a-timer.md) and the default of "At once".

## Design

"Private memory" in the [format](../../format.md#private-memory) and the
[private-memory skill](../../../.claude/skills/private-memory/SKILL.md) say what the
memory is. The README and the format change in the commit that builds this,
because they describe what is built.

### Where the two are

1. They are in a part of their own, `publishing`, and not in `preferences`. The page
   sends all preferences at once, so a page could put an old choice back, and could turn
   on "At once" without the question.
2. The part is an object with `when` and `privateImageBytes`. Each has a `value` and
   `chosen`, the time of the choice. Either can be missing. An older nntp2 keeps a part
   that it does not know.
3. `memory show` prints the part. `memory set` refuses it, and says to use
   `repository set`.

### Who reads them

`src/own/choice.ts` stays the one place, and gets them from `readOwnMemory`. It then
needs the user's key and is asynchronous.

| Who | Today | Then |
|-----|-------|------|
| Server | `ownStatus`, `repository publish` with `atOnce`, and `src/own/items.ts` for an image read git's settings | The same three read the memory |
| Command line | `isAtOnce` in `src/cli.ts` reads git's settings | It awaits the same function, once for each command, after its change |
| Page | `status.publishes` and `status.privateImageBytes` | The same. It never takes them from the memory itself, so there is one answer |

A change in the page still goes through `repository set`. A publish already makes the
page read the status again, so a choice that came with it shows.

### When there is nothing to go by

Publishing cannot be undone, so whatever is unclear counts as "When I press Publish":

1. No key, no memory, no such part, or a part of the wrong shape.
2. A memory with a `problem`, also when this process opened a good one before: another
   process, such as a command, has not. The one exception is `earlier`, where the later
   one is kept and written again.
3. The image limit is then 500 KB.

`repository set` with a memory that cannot be used changes nothing, says why, and exits
with 1. It points to "nntp2 memory set" and to "Settings", which ask to replace the file.

### What is in git's settings today

1. A value there counts while the memory is readable and has none, and moves into it with
   the next change of the memory. `withOldStopped` in `src/own/memory.ts` does the same for the
   groups. It is taken out of git's settings only after the memory is saved.
2. It gets the earliest time there is as `chosen`, so that any real choice wins. When
   two computers both bring a value from before, "When I press Publish" wins over "At
   once", and the smaller limit over the larger.
3. When the memory has a choice already, that one counts, and git's is removed.
4. No value stays no value. Someone who never chose, or went back before choices were
   kept, is still not switched.

### From one computer to another

1. Both choices follow the user to every computer, "At once" too. A choice arrives on
   another computer when that one next publishes: only a publish asks the host, and a
   fetch does not. On a static host a publish is refused when a post from
   another computer is missing here, and the choice comes with the commands that it gives.
   When only the memory there is another, it is taken as on a git host.
2. "At once" leaves straight away, with the publish that follows it. "When I press
   Publish" does too, as "Going back publishes the memory" says. The image limit leaves
   with the next publish.
3. A computer that still has "At once" learns that you went back from its own next
   publish. What you did there just before goes out with that one, and nothing after it.
4. The memory with the later `saved` is kept whole. That is not safe here: a fetch also
   saves the memory, so a computer that never got your choice would often have the later
   one and undo it. `keepLaterMemory` therefore takes each choice of this one part by its
   own `chosen`, the later one, whichever memory is kept. With equal times it goes by rule 2
   above. When the kept memory is the one here and a choice of the other is later, the
   memory is written with it. This is for these two alone.
   [merge-memory-by-time](../todo/merge-memory-by-time.md) is about all the rest.
5. `chosen` is never before that of the choice it replaces, as `saved` is not.
6. What waits on a computer where "At once" arrives goes out with the next thing done
   there. The user decided that: it is the same person, who chose this, and a choice that
   holds everywhere matters more than a draft they might have thought better of.
7. The publish that brought another choice says so once, among its warnings, in the app
   and in the command. It asks nothing:
   1. "You chose on another computer to publish at once, so that holds here too. What waits
      here goes out with the next thing you do. "When to publish" under "Settings" changes
      it." The command names `nntp2 repository set --publish on-demand` in place of the last
      sentence.
   2. "You chose on another computer to press "Publish" yourself, so that holds here too."

   A computer that is set up from the repository has nothing that waits, and gets no such
   line. The tick in the line over the tabs and `identity show` say what holds.
8. Someone who can write to the repository can put back an older memory, and with it an
   older choice. A process that starts later cannot tell. The README says so about the
   memory already, and [signed-index](../todo/signed-index.md) is about closing it.

### Going back publishes the memory

Someone who goes back to "When I press Publish" wants the other computers to stop, so the
choice does not wait. After `repository set --publish on-demand` is saved, the page and the
command run `repository publish` with `only: "memory"`, as they run it with
`only: "profile"` after a change to the profile. It needs `confirm` and no `shown`.

1. It commits `private-memory.txt`, sealed anew, and nothing else. Not the profile, not
   `.gitignore`, and no post, reply, reaction or image that waits. It does not make the
   index again: the index does not list the memory, and what it lists did not change.
2. `only: "profile"` cannot be used for it. That one sends the profile, and also what
   earlier publishes committed and could not push.
3. Those commits must not go along here. The host is asked first, as for any publish, for
   what did arrive. The rest is put back with `replaceCommits`, given every path that the
   commits changed since the commit that the host has. The files stay as they are on disk,
   and are listed as not published. Then the memory is committed.
4. When another computer published in the meantime, its commit is taken first, as for any
   publish, and the memory goes after it.
5. The checks for a key in a commit, for the wrong branch and for the wrong place still
   stop it. Something wrong with a post does not, because no post goes.
6. When it fails, the choice is still saved here. The page and the command say that the other
   computers have not got it yet, and why. It leaves with the next publish of any kind.
7. When it works they say "Published your choice, for your other computers. Nothing that
   you wrote went with it."
8. Anyone can see that a publish had only the memory. That is rare otherwise, so it can tell
   that something in "Settings" changed, and not what. The README says so.

### The new default

`startAtOnce` writes the choice into the memory, in the same change as the first profile,
and only when the memory has none. The three questions about the new default become:

1. **People who are set up already.** Still not switched. Now they choose once, and not
   on each computer. That holds for several checkouts of one person too.
2. **The text in place of the question.** Unchanged.
3. **One more computer.** No longer a question of its own: it follows the first. With no choice
   in the memory it starts with "When I press Publish".

### The command

`repository set --publish` and `--private-image-bytes` keep their arguments, their
question and their output. They write the memory in place of git's settings, so they hold
for every computer. `AT_ONCE_NOTES` adds that. The verb still publishes nothing itself. Whoever calls it does: everything after "at
once", as now, and the memory alone after "on-demand".

## Steps

1. `src/memory.ts`: the part `publishing`, its shape, and which of two choices is the later.
2. `src/own/choice.ts`: read and write the part, take over git's values, and the rules for
   when nothing is clear. Its callers await it.
3. `keepLaterMemory`: the merge of this part, and what it says when a choice arrived.
4. `publish` with `only: "memory"`, in `src/own/publish.ts` and `repository publish`.
5. `repository set`, `startAtOnce` and `memory set`.
6. The page and the command publish the memory after "on-demand", and show what arrived.
7. The texts below.

## Tests

1. A value in git's settings counts, moves into the memory with its next change, and is
   then gone from git's settings. No value switches nobody. A choice in the memory wins.
2. Each kind of `problem` but `earlier`, a missing key, a missing memory and a wrong shape
   give "on-demand" in the server and in a command, also when git's settings have "at-once".
3. Two computers: a choice made on one is on the other after both published. "On-demand" chosen
   on one is not undone by a memory that the other saved later, and the other way round.
4. "At once" that arrives with a draft waiting is said once by the publish that brought it,
   and the draft goes out with the next post there.
5. `memory set` refuses the part. A page that saves preferences leaves it as it is.
6. A second computer that is set up from the repository has the choice of the first.
7. Someone new has "At once" in the memory, and nothing in git's settings.
8. Going back with a new post, a changed profile on disk, and a commit that did not arrive: the
   host gets one commit with only `private-memory.txt`. All three still wait after it.
9. The same when the earlier commit did arrive, and when another computer published since.
10. Going back with no network keeps the choice, says that the others have not got it, and
    exits with 0. The next publish takes it along.

## Docs and skills

1. README: "Private memory", whose first point excludes the two and whose point 4 says that
   nothing merges, and what others can see there, `repository set` and `repository publish` under the commands, "Settings", and "Starting" where it
   says who starts with what.
2. `docs/format.md`: a row for `publishing` in the table of parts, and that it is merged.
3. Skills: `structure` rule 10, `private-memory` rule 8, `app` rule 5, `verbs` rule 9
   and what `content` is followed by, and `commands`, for `choice.ts` and for what a publish
   commits.
4. `app/web/Preferences.tsx`: the last sentence of the hint names the two, and alerts. It
   becomes "Whether you get alerts is kept on this computer."
5. `src/views.ts` and the head of `src/own/choice.ts`: "on this computer".
6. `docs/walkthrough.md`: an experiment without `--empty` has the memory of the real
   repository, and with it the choice. With `--empty`, which the scenarios use, everyone
   starts with "When I press Publish", as now.

## Done when

You choose "When I press Publish" on one computer, and after its next publish the
other has it too, and keeps it. A draft on the first is still not published. `git config --local nntp2.publish` in `me/`
prints nothing. `npm run check` passes.

## Result

Built as planned. The part `publishing`, its shape and `withLaterChoices` are in
`src/memory.ts`. `src/own/choice.ts` reads and changes the two, with `choicesOf`,
`ownChoices`, `setChoices` and `startAtOnce`. `src/own/memory.ts` takes over git's values
with `withOldChoices`, and merges in `keepLaterMemory`. `publishMemory` and `commitMemory`
in `src/own/publish.ts` publish the memory alone. The page does it with
`usePublishMemory` in `app/web/queries.ts`, and the command with `memoryNext` in
`src/cli.ts`. The words are in `src/privacy.ts`. `test/publishingchoice.test.ts` has the
tests, and `test/staticcomputers.test.ts` the one for a static host.

What differs from the plan, or was not in it:

1. The choice that arrived is in `chosenElsewhere` of the `PublishState` and not in its
   `warnings`, because the page and the command end the sentence differently. Both show
   it where they show the warnings of that publish.
2. A publish that brought a choice and then failed says so in its error. The choice
   holds by then, and nothing else would tell the user. A discard that asked the host can
   bring one too, and says so.
3. The commit of the memory alone has the name of the published profile as its author.
   The profile on disk can have a new handle that waits.
4. When the user agrees to replace a memory that does not open, what git's settings
   had is dropped and not taken over: the file that is given up can have had a later choice.
5. A memory that cannot be read at all, as with no permission, also counts as
   "When I press Publish", so that the status still shows.
6. With no memory, what git's settings have does not count, and moves into the first
   memory that is made, which the app does when it starts.
7. `repository publish --only memory` is an option of the command too, because the
   command and the route take the same.
8. On a static host, `upload` reads the memory that is there before it puts anything. The
   index does not name the memory, so nothing else told a computer that another one
   had published it, and its next publish undid the choice. With a memory that was never here
   it stops with `OtherMemory`, and `publish` takes that memory and tries again, once. A
   memory here that cannot be used stops the publish.
9. When the choice that was just made has an earlier time than one that comes from
   the host, as with a wrong clock, the later one holds, as planned. The page and the command
   then say that the choice was not kept, and not that it was published.
   The user decided this after the review: the later time holds. The cost is that with a
   wrong clock, going back to "When I press Publish" can be not kept. The user is told, and
   chooses again. Until then that computer still publishes at once. The other way, where
   the choice just made always wins, could lose an "At once" that was really chosen later,
   with no word about it. [same-user-concurrency](../todo/same-user-concurrency.md) keeps the case.
10. A command says that a choice arrived also with `--json`, on standard error, and when it
    changed nothing or failed after that. It is still said by nobody when the command or
    the app is stopped between taking the choice and saying it.
11. While a move is going on, the old place gets a memory with no such check. A choice
    that another computer published only there is not taken from it. That computer keeps its choice, and
    brings it along when it publishes to the new place.
