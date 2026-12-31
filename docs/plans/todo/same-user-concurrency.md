# One user in several places at once

Someone can use nntp2 on two computers, or in several tabs, windows and terminals,
at the same time. What they do in one place should not undo, repeat or contradict what they
do in another, also when the clocks of their computers disagree.

Parts of this have plans of their own, and stay there. This is for what is left, and
for one answer that holds for all of them:

1. [merge-memory-by-time](merge-memory-by-time.md): two computers change different
   preferences, and one of the two is lost.
2. [app-in-several-tabs](app-in-several-tabs.md): each tab alerts and counts as if it were
   the only one.

What is known and has no plan of its own:

1. Two fetches of one copy at the same moment can make each other fail, from two pages of
   the app, or a page and a command in a terminal. One of them shows "could not fetch"
   until the next fetch, and nothing is lost. The issue
   [two-fetches-at-once](../../issues/open/two-fetches-at-once.md) says where it happens.
   The answer this plan gives for one user in several places has to cover this case and
   fix it, so that the issue closes with the plan and needs no fix of its own.
2. A choice just made can lose to an older one, when a clock is wrong. You go back to
   "When I press Publish" on one computer, and "At once" from another has a later time, so
   "At once" holds. You are told that your choice was not kept, and choose again. The user
   decided that this is right for now, in
   [settings-in-memory](../done/settings-in-memory.md#result).

## Open questions

1. Whether something other than the clock should say which of two choices is the later.
2. Whether nntp2 should notice that the clock of a computer is wrong, and say so.
3. Whether some choices should win whatever their time, such as the one that publishes less.
4. Which other cases there are, such as the same post edited on two computers.
