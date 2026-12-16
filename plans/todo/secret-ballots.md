# Secret ballots

After: group-votes

A [group vote](../ready/group-votes.md) can be anonymous. Nobody, member or not,
learns how any one member voted: only the totals are opened. Members see who
voted, and people outside the group do not. It builds on
[private posts](../done/private-posts.md).

## Decided

1. Ballots are added up while sealed, and only the sum is opened. No member
   is trusted to count.
2. Opening the sum takes as many members as the quorum, each publishing
   their part after the vote closes. That many members acting together
   could also open one ballot, and with fewer the result is never known.

## Open questions

1. Which published scheme. It must let every ballot prove that it is one
   valid vote, and it needs a cryptography library, since WebCrypto cannot
   do it.
2. Who reviews the design and the code before anyone relies on it.
3. When it closes. The totals are sealed until the count, so nobody can
   tell whether the remaining members could change the result, and opening
   the sum twice shows how the members in between voted. It can close when
   every member has voted, or at a closing time once quorum is met.
4. What the app says about a unanimous result, which shows how everyone
   voted.
