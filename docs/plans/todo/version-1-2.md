# Version 1.2: what every reader agrees on

Build what is listed here next, one after another, and release them as
a set. Each changes what nntp2 signs, what a reader accepts, or what a reader
says of someone whose files it cannot use. Built apart and in another order,
readers would disagree for a while about whose content is in order, and a
mark beside a name would mean different things on different computers.

This file is the set. A plan is in it when it is listed under "The order",
and in no other way. It moves to `done/` when the last of them is released.

## Decided

The user said these on 2027-01-01.

1. This set comes before every other plan that is not already being built.
2. Its plans are built in the order below, and go out together.
3. [have-the-thing](../ready/have-the-thing.md) is in it, and early.

## The order

Each starts when the one before it is merged.

1. [have-the-thing](../ready/have-the-thing.md). nntp2 signs a reference only
   to what is here. It is first because it waits for nothing, and was already
   due in [version 1](../done/version-1.md).
2. [requires-header](../ready/requires-header.md). A file names what its
   reader has to support. Everything after it in this list can then tell an
   older reader to update.
3. [saved-settings](../ready/saved-settings.md). The private memory gets its
   new name, and is the first file to use the header.
4. [format-specification](format-specification.md). What each field may hold.
5. [sanitizers](sanitizers.md). One gate that checks every file against 4.
6. [violations](violations.md). What a person is told, and the 💀 beside a name.
7. [repair](repair.md). Tools to recover content that an upgrade did not
   bring forward rightly, to clean out what is left of lost content, and to
   prune what is kept for connections that are gone. It adds to 6, which
   keeps fixing your own content that has the 💀.

1 and 2 change different parts of the code, and may be built side by side.
3 is built alone: it changes nearly every file that names the private memory.

## The releases

1. Everything here goes to `alpha`, and nothing of it to `main` by itself.
2. `1.1.0` has 1 and 2. It goes out as soon as they are built: the header
   tells only readers that have it, so it is worth most when it is out well
   before something needs it.
3. `1.2.0` has 3 to 7, together. 3 must not be in the release that has 2, as
   [saved-settings](../ready/saved-settings.md) says. 4 to 6 change what
   counts as valid and put a mark beside a name, which every reader should
   start to do at the same time.
4. No plan has a changeset, so neither release is a `2.0.0`.
5. Another plan that changes the format waits for `1.2.0`, or is added to
   the list here by the user. Work that does not change the format goes on as
   before.

## Open questions

The order and the two releases are as they were proposed to the user, who has
not said otherwise. These are still to be answered.

1. How long `1.1.0` is out before `1.2.0`.
2. Whether each of these is reviewed before it is merged. Recommended for 2
   and 3, which change what every reader does.
3. 4 to 7 are in `todo/`. Each has open questions of its own, which are
   answered while 1 to 3 are built.
4. Whether [feed-index](feed-index.md) and
   [thread-in-index](thread-in-index.md) change `index.json` in a way that
   belongs here.
