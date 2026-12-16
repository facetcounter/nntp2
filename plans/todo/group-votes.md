# Group votes

A group can make a decision by vote. A motion offers several options and
names the members who may vote, which of them must vote, how many votes make
a quorum, and what share of the votes an option needs to pass. Each member's
vote is a signed item in their own tree, and every member's reader works out
the same result. [Secret ballots](secret-ballots.md) and
[ranked choice](ranked-choice.md) are later phases.

## Decided

1. A motion is a choice among options, not only yes or no.
2. The proposer chooses who can read the motion and its votes: everyone, or
   the members only. Members only needs
   [private posts](../done/private-posts.md).
3. Members do not have to be connections of each other. The motion says
   where each member publishes, and the tool fetches those copies for the
   vote alone.
4. A vote closes when no member who has not voted could change the result.
5. A member can change or remove their vote at any time, as they can any
   content. The result is what the members' trees say now, so a closed
   result can open again. A result that stays final needs an authority, and
   that belongs to [shared authority](shared-authority.md).
6. A motion has a closing time. The vote closes early by rule 4, and
   otherwise at that time, when the result stands if every required member
   voted and quorum is met. A vote's `created` time is the voter's own
   claim, so a late vote can be given an earlier time. We accept that for
   now, and the app says so.
7. A member sees a motion only if they pull the proposer. There is no line
   to paste.

The copies of members who are not connections go in `members.dir`, which
[group messages](../done/group-messages.md) made for the people in a group. Its
fetch deletes the copies that no group needs, so it has to count the members of
a motion too.

## Open questions

1. Whether abstaining is always offered, and whether it counts toward quorum
   and not toward the passing share.
2. What the app says when a result changes after it closed.
