# Have what you refer to

## Goal

nntp2 signs a reference to an item only when that item is on this computer. A
link, an answer, an acknowledgement or a mark to something that is missing is
refused, with the way to get it. So nobody tells the world by accident that a
private item exists, and nntp2 never has to guess who may read something.

## Design

### The rule

In the user's words, on 2026-12-28:

> You might be able to answer something from someone you don't follow but you
> have to have that thing. You can't guess at a thing you don't have and then
> guess at whether it's public or private

So for whatever refers to an item:

1. The item is here, in the version that is named, if one is named.
2. Who can read a response comes from the item itself.
3. When the item is not here, nntp2 signs nothing, and says that it is not here
   and how to get it. This holds for every kind of item, public or private.

### What is built

[private-events](../done/private-events.md) built the rule for replies and
reactions:

1. `sameReaders` in `src/verbs/readers.ts` refuses what is not here, and a version
   that is not here. It takes the readers from the item.
2. "Here" is the user's tree, a connection's copy, a copy for groups or events, and
   what a check or a lookup of ghosts found in the same process.
3. A placeholder in a thread has no "Reply" and no "React".

An audit on that day went through every other place that signs a reference. Most of
them keep the rule. The six findings below are what is left.

### One function for "here"

Today each verb decides for itself what is here, in five different ways:

| Who asks | Your tree and connections | Copies for groups, events and votes | Found by a check or a lookup | Found by `item find` |
| --- | --- | --- | --- | --- |
| `reply create`, `reaction create` | Yes | Yes | Yes | No |
| `answer`, `acknowledgement`, `trustmark create` | Yes | No | No | No |
| `vote create`, `result create` | Yes | Votes and results only, not the vote's question | No | No |
| The check of links when writing | Yes | Yes | No | No |
| The page, when it shows a link | Yes | No | Yes | Yes |

One function takes their place: what do I have of this item, and from where. It
gives every version that is here, with the source of each, and says so when one is
private and does not open. It reads only what is here and uses no network.
What a check, a lookup and `item find` found is in the memory of the process that ran
them (`wholeLibrary` in `src/verbs/feed.ts`, and `fetchedOf`), so a command never has
what another command found.

1. Every caller uses it, and names the sources that it accepts. `versionsHere`
   and the search in `inFeed` that `sameReaders` adds to it become this function.
2. When the item is here from a source that the caller does not accept, the caller
   gives that as the reason. It says "not here" only when that is true.
3. The refusal for what is not here is written once, with the way to get it.
4. The source never decides who can read a response. The item does.

### The findings

1. **Medium: a link to an item that is not here is signed in public.**
   `refuseLinks` in `src/verbs/readers.ts` looks for a private version among what
   is here. With nothing here it lets the link through, in a post, an offer, an event,
   a reply and an edit. It also does not look at what `item find` found: nntp2
   can say that an item is private, and then sign a public link to it. What gets out
   is the author and the id of a private item, and that the user knows of it.
   1. Refuse a link when the item is not here, and say "Try to fetch it first".
   2. Count what a check, a lookup and `item find` found as here. Otherwise links
      to posts that the page does show would be refused.
   3. In an edit, check only the links that the version before did not have. Otherwise
      an old post cannot be corrected once something it links to is gone.
   4. This reverses an earlier decision. A test in `test/links.test.ts` says "a link
      to an item that is not here is written", and changes.
2. **Medium: the text of a vote is not checked for links.** `motion create` never calls
   `refuseLinks`, so it signs a public vote with a link to a private item, which a
   post refuses, and a private vote with no word on who cannot open what it links to.
   Call `refuseLinks` there, and give its notes.
3. **Medium: the page offers to sign the result of a vote that is gone.** When a vote is
   removed after somebody signed its result, and before that is final, the page shows
   "Sign this result", which `result create` then refuses. `canSign` in
   `app/web/useMotion.ts` does not look at `gone`. Leave out `todo` for a vote that
   is gone, hide the button, and say that the result can no longer become final.
4. **Low: three verbs refuse something that is here.** For the reply of someone the user
   does not follow, under a private event, `acknowledgement create` and `trustmark
   create` say "you do not have that" and to pull. The user has it, and pulling never
   helps. `answer create` looks in the same places. Keep the sources that they accept,
   and give the real reason: "you can acknowledge only what a connection wrote", and
   the same for the others.
5. **Low: an edit signs again a reference to something that is gone.** Keep it. It is the
   first exception below.
6. **Low: `thread` can name a post that is not here.** Keep it. It is the second
   exception below.

### Two exceptions

The [format](../../format.md) and the content skill get both, so that nobody takes
them for faults:

1. A new version of your own item keeps what it refers to, also when that is gone.
   The reference was true when it was first signed, and the readers come from your
   own item. Refusing would stop someone cancelling an event because they removed
   its offer.
2. A name that is copied from the item answered: the `thread` of a public
   response, and the one sealed inside a private one. The item that is answered is
   here, and it decides who can read the answer.

### What the rule stops

private-events stopped four things that people could do before. The user decided on
2026-12-28 that this is what the rule means: "those are all good places to block
responding". So nothing here brings them back, and the copy that a page fetched only to look at
does not count as here.

1. **Something under a placeholder.** What was removed, or was written by someone the
   user does not follow, cannot be answered while it is missing. "Look for it" can
   bring the reply of a ghost here, and then it can be.
2. **A ghost's post on the page of ghosts.** It is a preview. Follow the ghost and
   fetch, and then the post can be answered.
3. **A ghost's reply, with the command.** What `ghost check` finds is known only to the
   process that ran it, so `nntp2 reply create` never has it.
4. **A `ref` that was not fetched yet**, as a script could give. Fetch first.

## Steps

1. Write the function and its tests, and use it in `sameReaders` with the sources
   it accepts today. Nothing changes for the user.
2. Use it in `answer create`, `acknowledgement create` and `trustmark create`, with
   the real reason (finding 4).
3. Use it in `refuseLinks`, with what `item find` found, and refuse a link to what is
   not here. Give `refuseLinks` the text before an edit (finding 1).
4. Call `refuseLinks` in `motion create` (finding 2).
5. Leave out `todo` and the button for a vote that is gone (finding 3).
6. Use it where votes and results look for the vote, and where the page shows a link,
   with the sources they accept today.
7. Write down the two exceptions (findings 5 and 6).

## Tests

1. The function gives each source by name, every version, and a private item that does
   not open as private and not as missing.
2. A public post, offer, event, reply and edit with a new link to something that is
   not here are refused, and nothing is written. The same after the item was removed.
3. A link to a private item that only `item find` found is refused. One to a public item
   that a check, a lookup or `item find` found is signed.
4. An edit that keeps an old link to something that is gone is signed. One that adds
   such a link is refused.
5. A public vote with a link to something private is refused. A private vote with one is
   signed, and says which voters cannot open it.
6. A vote that is gone has no `todo`, and the page has no "Sign this result" and says
   why.
7. `acknowledgement create` and `trustmark create` on the reply of someone the user
   does not follow, under a private event, give the real reason and do not say to pull.
8. An event whose offer is gone can still be edited and cancelled.
9. A reply to a reply still copies the `thread`, also when that post is not here.
10. A post in the preview of a ghost, and one under a placeholder, still have no "Reply"
    and no "React", and `reply create` on either is refused.

## Docs and skills

1. [format](../../format.md): "Links to items" says that a writer has the item, and
   "Threads" names the copied `thread` as an exception, with the other one beside the
   rules for a new version.
2. [README](../../../README.md): what it says of links to items, and of who can be
   answered.
3. [content skill](../../../.claude/skills/content/SKILL.md): the rule, the function
   and the two exceptions.
4. [verbs](../../../.claude/skills/verbs/SKILL.md) and
   [commands](../../../.claude/skills/commands/SKILL.md) skills: what a verb that names
   an item asks first.
5. `docs/walkthrough.md`: a step that links to something not here, if there is one.

## Done when

1. No verb signs a reference to something that is not here, but for the two exceptions.
2. No verb decides on its own what is here.
3. `npm run check` passes.
