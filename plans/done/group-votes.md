# Group votes

## Goal

A user asks a question with several options and names who may vote. Each of
them votes once, for good, and every reader works out the same count from
everyone's own repository. When it is over, people sign the whole result, and
once more than half of those who may vote have signed it, it is final.

## Design

There are three kinds of item, each signed by its author and kept in the
author's own repository: a **motion** asks, a **vote** answers, and a **result**
is one person's signature under the whole ballot. A motion is an item in the
feed, as a post is. It belongs to no chat or group.

Two words for the code and the format only: the app says "a vote" for the
motion, and "sign the result" for the result.

### The motion

An item with `type: application/x-nntp2-motion`. `title` is the question, and
the body, which may be empty, explains it in Markdown.

| Header   | Count | Meaning |
|----------|-------|---------|
| `title`  | 1     | The question. |
| `option` | 2-20  | One option: text on one line, at most 200 characters. They are numbered from 1, in file order. No two are the same. |
| `voter`  | 2-100 | `key=<public key> location=<location>`, and `required=yes` when the vote is worth nothing without them. No key is there twice. |
| `closes` | 1     | When voting ends. A time, as "Times" in the format has it. |
| `quorum` | 1     | How many must vote, from 1 to the number of voters. |
| `pass`   | 1     | A whole number from 50 to 99. An option passes with more than this share, in percent, of the votes that are not abstentions. |

1. It is public, or it is private and sealed to exactly its voters, as a
   [private post](../done/private-posts.md) is. Its votes and results are then
   private too, for the same people. The starter is always a reader, and need
   not be a voter.
2. `voter` is written and read as `member` in a
   [message](../done/group-messages.md) is, with the same rules for the
   location.
3. Only version 1 counts. A motion cannot be edited, or somebody's vote could
   end up under other words. Its author can remove it and start another.
4. The **ballot text** is what people vote on, written one way: the line
   `nntp2 ballot 1`, then as headers the motion's item key as `motion`,
   `closes`, `quorum`, `pass`, each `voter` in file order as its key and then
   ` required` if so, `title`, and each `option` in file order, and then a
   blank line and the body. The blank line keeps a body that starts with
   `option: ` from passing for one more option, so a result's body reads back
   one way. The **ballot hash** is the SHA-256 of it in lowercase hex. It
   stays the same when the motion is sealed again or brought to a newer
   version of the format.
5. The title is not empty. An option has 1 to 200 Unicode code points, and two
   are the same when they are the same bytes.

### The vote

An item with `type: application/x-nntp2-vote`, with no title, file or body, and
one `ref`: the motion, with version 1.

| Header   | Count | Meaning |
|----------|-------|---------|
| `choice` | 1     | The number of an option, or `abstain`. |
| `proof`  | 1     | The voter's signature of the choice alone. |
| `seen`   | 0-99  | `key=<public key> choice=<choice> proof=<proof>`: another person's vote that the voter had when they voted. |

1. A **proof** is the Ed25519 signature, with the voter's own key, of this
   text, where each line ends with a newline: `nntp2 vote 1`, the ballot hash,
   the choice. Nothing else that nntp2 signs starts that way, so no other
   signature can pass for one.
2. Anyone who has the ballot text can check a proof, with no file from the
   voter. So a `seen` line shows what someone voted, also after they removed
   the vote, and nobody can write one for a vote that was never made.
3. The tool puts every vote it knows in `seen`, also those that it has only from
   somebody else's `seen`. A reader ignores a line whose proof is wrong, whose
   key is the voter's own, or whose key is not a voter's. A line that does not
   parse leaves the whole vote out.
4. Abstaining is always possible.
5. A vote and a result on a public motion are public. On a private one they
   are private, and their author and `to` are exactly the motion's author and
   voters. Any other is left out.

### A vote is for good

1. The app offers no "Edit" or "Remove" on a vote that is published, and the
   commands refuse. Until it is published, nobody has it, and it can be
   removed and made again.
2. The text beside the button says so before: "You vote once. After it is
   published you cannot change it or take it back, and others keep proof of
   it." This is the one thing in nntp2 that other people keep about a user on
   purpose, and the [content skill](../../.claude/skills/content/SKILL.md)
   gets the exception.
3. Someone can still change their own repository by hand. If no one had seen
   the first vote, nobody can tell, and nothing is lost. If someone had, there
   are two proofs of different choices by one person. That person **voted
   twice**: none of it counts, and the app names them. Both proofs are their own
   signatures, so nobody can do this to somebody else.

### Counting

Each reader works this out, and stores it nowhere. The votes come from the
trees of the voters, and from every `seen` and every result that the reader has.

1. A vote counts when its proof is right, its voter is named in the motion, and
   there is no proof of another choice by the same person.
2. It must also be in time. One whose file is there is in time when its
   `created` is not after `closes`. One known only from somebody else is in time
   when that person's vote is, or when a result names it. Any one of these is
   enough, so a file dated after `closes` is in time when a vote in time has it
   in `seen`. A voter can put a false date on a late vote. Signing the result
   ends that.
3. With a final result, the votes in it count, and no others.
4. The outcome is one of these:
   1. An option **wins** when at least `quorum` people voted, everyone who is
      required did, and it has more than `pass` percent of the votes that are
      not abstentions. As `pass` is at least 50, only one can.
   2. Otherwise there is **no decision**, with the reason: too few voted, who
      was required and did not, or that no option had enough. A tie is one of
      the last.
   3. An abstention counts toward `quorum`, and as the vote of someone who is
      required.
5. A tie is a tie. Nothing in the count depends on when a reader received
   what it has, only on the files themselves.

### Broken

A vote can go wrong in ways that the count alone does not settle. The reader
then marks it **broken**, still shows whatever it can count, and says why. In
many cases people can take the outcome and move on. When they disagree, they
can start the vote again.

1. **Two texts of the question.** A voter signed a result over another ballot
   text for the same motion. With the motion there, its author rewrote version
   1 after people voted. With the motion gone, someone may have made a text up.
2. **Someone voted twice.** Their votes do not count, and the app names them.
3. **A known vote was left out.** A final result leaves out a vote that one of
   its own signers had in their `seen`.

When the motion is gone, the question shown is the ballot text that more of
its own voters have their own file for: a vote whose proof is over it, or a
result whose body it is. Of two with as many, the one with the lesser hash. A
`seen` or a `vote` line does not count for this: anyone can make many keys and
sign with them, and a reader has only the files of people it reads.

### Signing the result

An item with `type: application/x-nntp2-result`, with no title or file, one
`ref` as a vote has, and one `vote` header for each vote that counts, written
as `seen` is and sorted by key. Its body is the ballot text.

1. Voting is **over** at `closes`, or when everyone who may vote has: when
   there is a right proof by each, also by someone who voted twice. As a vote
   is for good, there is nothing to wait for then. It is not over early for any
   other reason.
2. After that, each person who may vote can press "Sign this result", whether
   or not they voted. The app fetches everyone's votes first and shows what it
   found. The verb takes the `hash` of what was shown, and refuses when the
   result is another by now, as `repository publish` does.
3. Two results are the same when they name the same votes and have the same
   body. The outcome is not written down: it follows from the votes.
4. The result is **final** when more than half of those who may vote have
   signed the same one. Only the newest signature of each person counts. Those
   who did not vote count in the number, so that two different results cannot
   both get there.
5. A vote that is found afterwards does not count. The app still shows it:
   "brianKantor voted, and is not in this result." It does not say why,
   because it cannot know whether that vote was late or left out. When
   somebody who signed had it in their `seen`, it says that too.
6. People may sign different results, because a vote reached one of them and
   not another. The app then says which votes differ. Anyone can fetch and
   sign again.
7. The body keeps the question. The proofs are over its hash, so if the motion
   is removed, a result still shows what was asked, with proof.
8. A reader leaves out a result signed by someone who is not a voter, one whose
   body is not the ballot text, and one with a `vote` line that does not parse,
   is not sorted by key, names a key twice or someone who is not a voter, or
   has a wrong proof. It does not check when a result was signed.

What this does not protect against, and the app says where it matters:

1. More than half of the voters together can leave out a vote, or let a late one
   in. They cannot change one or make one up.
2. Where fewer than half come back, the result is never final. The count still
   shows.

### Fetching

1. A user sees a motion only when they or a connection of theirs started it.
   The form offers only connections who have added the user, and says why
   another cannot be chosen, as "New message" does.
2. Voters need not be connections of each other. For a motion that names the
   user, a fetch also reads the voters who are not connections. Their copies are
   in `members.dir`, made by `src/copies.ts`, with the same limits and the same
   rule for which address is used: "Where to read someone" in group messages.
   The 100 copies of one fetch are shared with groups.
3. Nothing is taken from such a copy but votes and results for known motions.
4. It stops when the result is final, or 30 days after voting is over. "Fetch
   the votes" on the motion does it once more. `group pull` deletes a copy only
   when neither a group nor a motion needs it.
5. Someone who can see a public motion and is not a voter sees what their
   connections' trees and the `seen` lines in them show, marked "as far as you
   can see". "Fetch the votes" reads the others, and says first that it tells
   their hosts. Nothing reads them unasked.

### The verbs

| Verb | Reads or changes | Input | Command |
|------|------------------|-------|---------|
| `motion create` | changes | `title`, `text`, `options`, `voters`, `required`, `closes`, `quorum`, `pass`, `private` | `motion create --title <t> --option <o>... --voter <who>... --closes <time> [--quorum <n>] [--pass <n>] [--required <who>...] [--private] [-m <text>]` |
| `motion list` | reads | none | `motion list` |
| `motion pull` | changes the copies, network | `ref`, or none for all that are open | `motion pull [<motion>]` |
| `vote create` | changes | `ref`, `choice` | `vote create <motion> --choice <n>\|abstain` |
| `result create` | changes | `ref`, `shown` | `result create <motion>` |

1. Without `quorum` it is half of the voters, rounded up. Without `pass` it is
   50.
2. `vote create` refuses: after `closes`, for someone who is not a voter, and
   when the user has a vote there, unless it has the same choice, which writes
   nothing. `result create` refuses until voting is over.
3. `Feed` gets, for each motion in it, the options with their counts, who voted
   for what, who has not voted, the outcome, who signed, what is odd, and what
   the user can do now.
4. These are published as anything else is: with "Publish", or
   [at once](../done/publish-modes.md) when that is built and chosen.

### The app

1. "Start a vote" is beside "Post". The form asks for the question, the
   options, who may vote and when it ends. Who can read it is "Everyone" or "Only
   the voters". "More" has how many must vote, the share that is needed, and who
   is required. The user is a voter unless they take themselves off.
2. In the feed it is a card: the question, the text, the options as radio
   buttons with "Abstain" and "Vote", and when it ends. It can have replies and
   reactions, as a post can. They change nothing in the count.
3. Votes show with names as they come in, also before the user has voted. The
   card says "3 of 5 have voted".
4. Afterwards it has the outcome in words: "Option 2 leads. Signed by 2 of 5,
   final at 3." and then "Option 2 won. Final, signed by 4 of 5."
5. Votes and results are not items of their own in the feed. In the list of
   what is not published, a public one is "your vote" or "your signature under a
   result", and a private one is "a private item".
6. A line at the top of the feed says when a vote waits for the user, to vote
   or to sign, and leads to it. "Not now" hides it until the next fetch.
7. `feed show` prints the same, with the command for what can be done.

### What else changes

1. `item edit` refuses all three kinds. `item remove` refuses a vote and a
   result that are published. It removes a motion, after saying that votes
   already made stay.
2. [Discard](../done/discard-unpublished.md) and "Remove" treat an unpublished vote as
   any other item. After a publish that failed, a vote may have gone out, so
   neither removes it until the host has been asked.
3. An nntp2 from before this shows the three as items of a type it cannot show.
   The format stays version 1.

### Left out

1. [Secret ballots](../todo/secret-ballots.md) and
   [ranked choice](../todo/ranked-choice.md).
2. Votes that anyone may take part in. Anyone can make many keys.
3. Voting inside a chat.
4. Changing a vote.
5. Anything more against a late vote or one that was left out. What can be done
   unseen is in [encryption-explainers](../todo/encryption-explainers.md), for
   when that is written.

## Steps

1. The three types, the ballot text and the proof in `docs/format.md`, and
   `src/ballot.ts`, with no Node code.
2. Counting, as a function of the motion and everything that is known.
3. The verbs `motion create`, `vote create` and `result create`.
4. The copies, `motion pull`, and what `group pull` keeps.
5. The feed and the commands.
6. The app.
7. The documents, the skills and the site.

Steps 1 and 2 hold the rules. Their review is
[group-votes-review](../reviews/group-votes-review.md), and no step waits for it.

## Tests

1. **The ballot text** has one form, and its hash does not change when the
   motion is sealed again or upgraded. Any other word, order or number gives
   another hash.
2. **A proof** fails for another choice, another motion, another key, and for
   any other file that nntp2 signs.
3. **Each rule** for the three types, broken one at a time, leaves the item out
   and the rest standing.
4. **Counting:** a win, a tie, too few, a required person missing, all
   abstaining, a share of exactly `pass`, a late vote, and a vote from someone
   who is not a voter.
5. **The same count** for every reader who has the same files, in whatever order
   they came.
6. **A vote that was removed** still counts for whoever has it in a `seen`.
   Someone who changed theirs after it was seen voted twice, and is named. A
   false `seen` line does nothing.
7. **Signing:** not before voting is over, and at once when everyone has voted.
   It is final at more than half and not at half. Two different results each say
   what differs. Signing again replaces the first. A vote that came later
   changes nothing.
8. **The motion is removed:** the result still shows the question. With a false
   text in the body, the proofs fail.
9. **Private:** no outsider can read the question, the voters, a vote or the
   result. Someone who is not a voter sees nothing of it.
10. **Fetching:** voters who are not connections are read for a motion that
    names the user, and for no other unless asked. A fetch for groups does not
    delete their copies.
11. **The app:** the card in each state, what is said before voting, and the
    accessibility tests. The options are a `fieldset` with a `legend`, and the
    counts do not rely on colour.
12. **Broken:** each of the three reasons marks the vote broken, and the count
    stands. A vote with nothing wrong is not broken. With the motion gone, the
    real text is shown over a made-up one, also one whose result names many
    keys made for it. The card says why it is broken, and still shows the
    count.

## Docs and skills

1. **Format:** a section "Votes", the table of types, and "What a reader must
   tolerate".
2. **README:** a section "Votes", the command list, the file list and "The local
   app".
3. **Skills:** content, for what others keep about a vote, connections, verbs
   and app.
4. `docs/walkthrough.md`, with a vote among three, where one is not connected with
   the others, up to a final result. `site/verbs.ts`, and "Votes" in
   `site/groups.html`.

## Done when

1. Phil starts a vote among Phil, Brian and facetcounter-test. All three vote and
   two sign, and each sees the same final result.
2. Brian then deletes the vote from `me/` by hand and publishes. The result
   stands, for everyone.
3. `npm run check` passes.

## Result

Built in the seven steps. What it touched:

1. `docs/format.md`: "Votes", the three types in the table, "What a reader must
   tolerate", and votes and results in the rule for threads.
2. `src/ballot.ts`, new, with no Node code: the three types and their rules,
   the ballot text, proofs, `count`, and `ballotFrom` for a motion that is
   gone. `src/item.ts` writes and checks the headers through it.
3. The verbs in `src/verbs/motion.ts`, `vote.ts` and `result.ts`, with
   `motion create`, `motion list`, `motion pull`, `vote create` and `result
   create`, and their commands in `src/cli.ts`. `item edit` and `item remove`
   in `src/verbs/item.ts` refuse what the plan says.
4. `src/motions.ts`, new: whom to read for votes, and what to take from their
   copies. `src/groups.ts` reads them in `group pull`, within the same 100, and
   keeps their copies.
5. `src/votes.ts`, new, with no Node code: `motionViews`, each vote as the
   reader shows it. `src/feed.ts` puts it on the motion's thread as `motion`,
   and keeps votes and results out of the threads. `feed show` prints it, with a
   line at the top for each vote that waits.
6. The app: `app/web/Motion.tsx` and `useMotion.ts` for the card,
   `StartVote.tsx` and `useStartVote.ts` for the form, and the line over the
   feed in `Feed.tsx`. `src/own/publish.ts` names a vote and a result in the
   list of what is not published.
7. Scenario 39 in `scripts/walkthrough.ts` and `docs/walkthrough.md`, the
   README, the skills for content, connections, verbs and the app,
   `site/verbs.ts` and "Votes" in `site/groups.html`.
8. Tests: `test/votes.test.ts` for the rules and the count,
   `test/motions.test.ts` for the verbs, the copies and the feed,
   `app/web/Motion.test.tsx` and `useStartVote.test.tsx`, a vote in
   `app/web/accessibility.test.tsx`, and the lists of verbs in the tests that
   have them.

What differs from the plan, and why:

1. "Broken", with its three reasons, and "A tie is a tie" were decided with the
   user while steps 1 and 2 were built, and are in the plan above.
2. The user is a voter unless they pass `--not-voting`, or untick "You" in the
   form: the plan says that they are, and the verb needed a way out.
3. "Start a vote" is a button under the box for a post, and opens its own
   form. A form cannot be inside another.
4. "Fetch the votes" is on every card that is not final, not only for someone
   who may not vote. It asks first only then.
5. A voter whom the user does not follow is shown by the start of their key.
   [voter-names](../todo/voter-names.md) is for naming them as the motion's
   author does.
6. In the form, only connections can be made required. `motion create
   --required` takes the user too.
7. `group pull` keeps the copy of a voter for one fetch after the result became
   final: the fetch that brings the result counts with the copies from before
   it.
8. Done when 2 is step 7 of scenario 39: Brian deletes the vote file, and the
   result stands for all three.
