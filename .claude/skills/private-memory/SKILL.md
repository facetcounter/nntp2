---
name: private-memory
description: Read this when you change `src/memory.ts`, `src/own/memory.ts`, `src/verbs/memory.ts`, `app/web/useStored.ts` or `app/web/useKept.ts`, or add something that nntp2 remembers about its user.
---

# The private memory

`private-memory.txt` is what the app remembers about the user, sealed so
that only they can open it. "Private memory" in the
[format](../../../docs/format.md#private-memory) has the bytes and the checks.
How anything is sealed is in the
[keys-and-encryption skill](../keys-and-encryption/SKILL.md). Which commit holds
the file is under "Publishing" in the [commands skill](../commands/SKILL.md).

## The file

1. Seal and open it only with `sealMemory` and `openMemory` in `src/seal.ts`.
   They are the same code as for a private item with another fixed set of
   texts, so that no key of one opens the other. Never let a caller pass a
   text, a size, a key or a salt.
2. Seal it to the key from `encryptionOf` for the user's own secret, and never
   to the `encrypt` header of a profile on disk, which could be another's.
3. Use a new content key and salt for each save, also when nothing changed.
4. Check the signature under the user's own public key first, with
   `checkMemory` in `src/memory.ts`. Never open a file that the user did not
   sign: anyone can seal to their key.
5. Write over a file that does not open, or that the user did not sign, only
   after they agree: what they had may still be in the history. Never write over
   one of theirs in a newer format. Say in the question why it cannot be used: one
   that they did not sign means that someone else wrote to their repository.
6. Write `saved` in UTC with at most three digits of a second, and refuse any
   other, and any after `LAST_TIME`, before opening: it goes into both keys, and
   Node makes no key from a long one. Do not let it count the changes either:
   anyone can read it. `savedAfter` gives every publish a whole second, also when
   the clock is right, and only the saves in between, which nobody sees, a
   millisecond each when the clock is behind.
7. Change a part through `changeOwnMemory`, which keeps the parts it does not
   know. No message may repeat a value from it, but for the names and regions of buckets,
   when a verb of `guest` cannot tell which one is meant.
8. Take the memory of another computer only through `keepLaterMemory`, which
   keeps the one with the later `saved`, whole, but for the part `publishing`. A publish seals the memory
   anew, and that must not make it the later one: `beforeSeal` holds the time
   it had, until `memoryArrived` says that the publish is on the host.
9. Of each choice in `publishing`, keep the one with the later `chosen`, whichever
   memory is kept, with `withLaterChoices`. A fetch also saves the memory, so
   `saved` alone would undo a choice that the user made on another computer. With
   equal times take the one that does less: "on-demand", and the smaller limit.
   Tell the user once when what holds has changed: `choiceArrived` gives that to
   the publish or the discard that brought it, and `choiceNotTold` to a command that ends
   without having said it. When it is not what the user just chose, do not say that
   their choice was published.
10. Read `publishing` only through `src/own/choice.ts`. Publishing cannot be
   undone, so with no memory, a `problem` other than `earlier`, or a part of the
   wrong shape, the answer is "on-demand". Never go by what this process opened
   before: another process, such as a command, has not. Never let `memory set` or
   the page's preferences write it: that would skip the question before "at once".

## The page

1. A component reads and changes a preference with `useStored`, as "State" in the
   [front-end skill](../front-end/SKILL.md) says. When one preference holds a list that
   something else also writes, as `guest-buckets` does, give `useChangePreferences` a
   function: it gets what the memory has just before the write. A list that the page read
   earlier would take out what a command added since.
2. Take only the look from the browser until a memory that can be used is read.
   Anything else that is there may be older than what the user chose last, and
   could turn off the question before a publish.
3. Once the memory has preferences, remove what else the browser holds for this
   identity. Leave what it holds for another: that belongs in the memory of that
   one.
4. Send nothing by itself to a memory with a `problem`. A change by the user leads
   to the question in `MemoryQuestion`.

## What to tell a user

1. Anyone can see that a user has a private memory, when each publish was, and
   its size in steps of 10 KB. A wrong clock can also show that something changed.
2. Every version that was published stays. A key that leaks opens them all.
3. Whoever can write to the repository can put back an older one, or take it away,
   and only an app that was running already keeps the later one. With none there,
   any other starts an empty one and says nothing.
