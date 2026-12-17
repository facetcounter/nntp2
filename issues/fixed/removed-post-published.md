# A removed post is still published after a failed publish

Level: medium
Confirmed: yes

## Where

`publish` in `src/own/publish.ts`, `removeOwnItem`, `removeOwnVersion` and
`REMOVED` in `src/own/items.ts`, and the questions and messages about removing
in `app/web/Own.tsx`, `app/web/Publish.tsx` and `app/web/useFeedActions.ts`.

## What happens

1. A publish commits and then pushes. When the push fails, the commit stays.
   Removing a post from that commit only deletes the file. The next publish
   makes a second commit, with the removal, and pushes both. The post is in
   no list and no feed, and its text is in the public history for good. The
   same happens with a reply, a reaction and an image, and with an edit that is
   replaced or removed before the next publish.
2. Nothing says so. The question before a removal, and the message after it, are
   the same for every item: "If you had published it, copies may remain." The
   app does not know whether the item was published, so someone who removes a
   post that nobody has seen is left to wonder, and someone in the case above is
   not told that it is about to go out.

Removing an item that no publish has touched works: it is deleted, and nothing
is left to publish.

## How to see it

1. Publish a profile. Then have `me/` push to an address that is not there:
   `git remote set-url --push origin /nowhere`.
2. Write a post and publish. The push fails.
3. Remove the post.
4. Put the address back, and publish.
5. `git log -p` in the remote shows the text of the post.

## What should happen

"Remove" is one button that removes the whole item, every version, and works the
same for the user whether or not it was published.

1. A publish sends only what the user has now. When commits of an earlier
   publish are not on the host, it replaces them with one commit of what is
   there now.
2. It asks the host first, because a push can arrive and still report a
   failure. Commits that did arrive are published, and stay. When the host has
   commits that this computer does not, it refuses, as now.
   [discard-unpublished](../../plans/done/discard-unpublished.md) needs the
   same check, so whichever is built first makes it for both.
3. The question before a removal, the message after it and the command say which
   of these is so:
   1. It was never in a publish: "This was never published, so nobody has it."
   2. It was published: "Copies may remain."
   3. It was in a publish that failed, and the host has not been asked: "An
      earlier publish may have sent it."
4. An item with a published version and an unpublished edit counts as
   published.

## Result

1. `afterSent` in `src/own/host.ts` asks the host what it has, whenever there
   is a commit that no branch of `origin` is known to have had. `publish` then
   replaces the commits that did not arrive with one of what there is now,
   through `replaceCommits` in `src/git.ts`. Commits that arrived stay.
2. A host that cannot be read is unknown. Nothing is committed, replaced or sent
   then. A commit on the host that was never on this computer is refused.
3. A commit can arrive after it was replaced. It is known by git's own log of
   where `HEAD` was, and what is new goes after it.
4. One publish waits for another, with `sending` in `src/own/lock.ts`. Otherwise
   one could replace the commit that another is sending.
5. Publishing the profile alone takes along what an earlier publish had,
   without what was removed or changed since. `holdsRemoved`, which held the
   profile back until then, is gone.
6. `sent` on an item, a message and in what a removal gives is `no`, `yes` or
   `maybe`. The words for each are `SENT_NOTE` in `src/privacy.ts`, for the
   app and the commands.

The tests are in `test/notarrived.test.ts`, and for the page in
`app/web/Feed.test.tsx`.
