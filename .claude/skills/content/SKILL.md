---
name: content
description: Read this when you add a kind of content, change what is stored in a content repository, or write code that reads someone else's content.
---

# Content

## What content is

1. A user's content is everything they publish: posts, responses, reactions,
   and their profile with its connections.
2. All of a user's content lives in that user's content repository, and
   nowhere else. See "Content repositories" in the [format](../../../docs/format.md).
3. A response or a reaction belongs to the person who made it, not to the
   author of the item it refers to. Store it in the responder's repository,
   as an item with a `ref` header. A reaction is an item of type
   `application/x-nntp2-reaction`, defined under "Reactions" in the format.
   `REACTION_TYPE` and `isEmoji` in `src/item.ts` hold its rules, so the
   writer and the reader share them. A message has its type, its rules and its
   group in `src/message.ts`, and an acknowledgement and a confirmation theirs
   in `src/acknowledgement.ts`, for the same reason. A trust mark has its rules
   and the text hash in `src/trustmark.ts`, and `canBeMarked` in `src/item.ts`
   says what can have one. A motion, a vote and a
   result have theirs and the count in `src/ballot.ts`.
4. Do not add a feature that stores one user's content in another user's
   repository. That includes reply lists, reaction counts and mentions. The
   reader works these out from the repositories it has. The one exception is
   a vote: the `seen` lines of a vote and the `vote` lines of a result keep
   other people's proofs on purpose, so that a vote stays for good. See
   "Votes" in the [format](../../../docs/format.md).
5. A reader counts reactions when it builds the feed and never stores the
   count, not even in the reader's own tree. A stored count would be wrong
   the moment anyone adds or removes one.
6. A new kind of content is an item with its own `type`, or a new header in
   the profile. Do not add a second file format or a second place to keep
   things.
7. An image is part of the item that names it, not content of its own. It is
   in `files/`, as "Files" in the [format](../../../docs/format.md) says. That of
   a private post is encrypted there, as "Sealed files" says. Any
   other kind of file needs a change to the format first.

8. A public response says which thread it is in, with `thread`, as "Threads"
   in the [format](../../../docs/format.md) says. `reply create` takes it from
   the item answered as the feed has it, also one found in a ghost's
   repository, and `editOwnItem` keeps it. Work out none for an item that has
   none: a guess would place a reply in the wrong thread for every reader. An
   event of an offer has a `thread` and starts one of its own all the same, so a
   reply to it names the event. Ask `isAnyEvent`, and not whether there is a
   `ref`, to know what starts a thread.
9. A post, a reply or a message has the tags that its author wrote in its body as
   `#words`, as "Tags" in the [format](../../../docs/format.md) says. Whatever
   writes one, or an edit of one, takes them from `tagsIn` in `src/tags.ts`,
   and never from an option or a box: the text and the header could then
   disagree. Whatever reads takes `tags` of the `Item`, and never looks for
   `#words` in a body to decide what is under a tag. Ask `canHaveTags` in
   `src/item.ts` only about tags, and `isMarkdown` there about what only a post or a
   reply has, such as a `feed` or a `file`: a message has tags and none of those.
10. A link to an item is not a response. It is Markdown in a body, with no `ref`
   and no `thread`, and it moves nothing, as "Links to items" in the
   [format](../../../docs/format.md#links-to-items) says. Find links only with
   `linksIn` in `src/links.ts`, and say what one names only with `linkViews` in
   `src/feed.ts`, which has to be told whether the item with the link is private.
   Whatever writes a text calls `refuseLinks` in `src/verbs/readers.ts` before it
   signs, with the public keys of who can read the text, and gives the notes it
   returns. It refuses a link from something public to something private, which would
   tell everyone that the item exists. Show a private item only behind a link in
   something private, and only when it opens. Otherwise show whose it is and nothing
   else. Take no words of a private item for the link that the page writes. Never fetch
   an item to show a link: only `item find` does, when the user asks.
11. A kind of content with a place of its own in the reader, such as a photo,
   is an ordinary post with a `feed` header and rules of its own, as "Photos"
   in the [format](../../../docs/format.md#photos) says. Put its rules in one
   file that the writer and the reader share, as `src/photos.ts` is, and add
   it to `ownFeed` in `src/feed.ts`, the one place that says which list an
   item is in. `writeItem` refuses to sign one that breaks a rule, because a
   reader would show it as a post, which its author did not ask for.
12. An item with a `feed` that breaks a rule of that feed, or with a `feed`
   the reader does not know, is an ordinary post and never invalid. Keep a
   limit of the format in the reader too, as `photoParts` cuts a caption that
   another tool made too long: a writer that is not ours need not keep it.
13. Decide what belongs to a feed by the latest version, and take whatever
   answers it out of the threads with it, as `takeApart` does. A reply to a
   photo would otherwise start a thread under a placeholder.
14. State that its author changes, such as whether an offer can be had, is a
   header of the item, and changing it signs the next version with every
   other header as it was, as `editOwnOffer` in `src/own/items.ts` does. The
   latest version is then the state, and nothing else has to be read for it.
   `cancelOwnEvent` does the same for an event that is called off.
   Say in one function what the headers come to, as `offerState` in
   `src/offers.ts` does, and give it the clock: an offer that ends does so
   with no new version. An unknown value means what no header means.
15. Something that a person says about an item in one word of a fixed list,
   such as "interested", is an answer, in `src/answer.ts`: it is neither a
   reply nor a reaction, and only the latest of each person counts. Keep it
   for any kind of content that asks a question, and let the kind decide
   which words it takes, as `takes` in `src/verbs/answer.ts` does. An answer is
   private when what it answers is, and by one of its people: give
   `countingAnswers` who they are, or it takes only public ones.
16. A response can be shown with what it answers, and not as a reply. An
   event attached to an offer to teach connects it with a real opportunity to
   learn. It is an event as any other, with a `ref`, and no second kind of
   thing: write "an event of an offer", and not "a date". The offer has it in
   `dates`, because its card calls them dates. Its
   author has to be that of what it answers, or anyone could add to someone
   else's offer. What it is then depends on something else, which may not be
   here. Decide that in one function that is given a way to look it up, as
   `isAnyEvent` in `src/events.ts` is, and call it wherever the kind matters:
   `isEvent` alone leaves out every event of an offer. In the feed decide it before
   anything is taken out, as `buildThreads` does, or what is only hidden would
   count as missing.
17. Do not let an author change what people have answered to. The `when` of an
   event stays through every edit: its author cancels it and writes another.

## The owner controls it

1. A user may change their own content repository in any way, at any time.
   They may edit, remove single items, remove everything, or take the
   repository off the internet.
2. Only the owner writes to a content repository. The tool writes to `me/`
   when the user asks it to. In `connections/`, the tool fetches and reads,
   and never creates, edits or commits anything.
3. Do not build anything that depends on content staying put. There is no
   permanent link, no guarantee that a version stays unchanged, and no
   guarantee that a repository is there tomorrow.
4. Control ends at the owner's own repository. See "Published is permanent".

## Published is permanent

1. Assume that anything published stays on the internet forever. The owner
   can change or remove their own copy. They cannot change what other people
   already fetched, copied or quoted.
2. Never tell a user that removing or editing content makes it gone. Say
   what the command did: it changed what their repository serves from now on.
3. A command that removes or edits content must say that copies may remain,
   unless it was never in a publish. Take the words for a removal from
   `SENT_NOTE` in `src/privacy.ts`, by what `sentOf` in `src/own/host.ts`
   says. A publish that failed may have arrived, so never say then that nobody
   has it. What remains includes the content repository's own git history,
   which still holds every version ever pushed.
4. Tell the user this in plain words before every publish, and do not publish
   until they have seen it. The tools keep no record of what a user has seen, so
   the warning is shown each time. For the profile, which is published as soon
   as it is signed, the words are beside the button, and a command prints them.
   Someone who chose to publish at once saw both warnings, and `AT_ONCE_NOTES`
   in `src/privacy.ts`, when they chose it. Whoever is new starts so, and saw
   `startsAtOnce` there beside the button that made their first profile. After
   that only the one before a private item is signed still shows.
5. Do not build a feature whose safety depends on recalling content: no
   "unsend", no expiring posts, no delete-for-everyone.
6. The same applies to the profile and its connections. A removed connection
   was still publicly listed for as long as the line was there.

## Reading other people's content

1. Missing content is normal, not an error. A missing user, repository,
   item, version, profile or connection must never stop the rest of a page
   or thread from showing. The cases are listed under "What a reader must
   tolerate" in the format.
2. Show a placeholder where something is missing, and keep everything that
   depends on it. A response to a removed post still shows.
3. Never throw past the code that reads one file. Read each file on its own,
   and turn a failure into "missing" there.
4. Treat a file that fails verification as missing. Do not show any part of
   it, and do not show it with a warning.
   A header that verifies and that this version cannot use is another matter: see
   rule 11.
   Refusing is half of it. When you add a check of what is fetched, also give the
   publisher a way to find their own file that fails it, and to put the right one
   back. Otherwise what they wrote stays missing for everyone, and nothing tells
   them. A file that was replaced on a static host is
   [not put right yet](../../../docs/issues/open/replaced-file-stays.md).
5. Show a connection's content as it is in the newest copy of their repository
   that the reader has fetched. Content they edited shows as edited, and
   content they removed stops showing. This is a courtesy the reader extends
   by default. It is not a promise the format can make, and other readers
   may behave differently.
6. Do not dig removed content out of a clone's git history to show it.
7. When a connection's repository cannot be reached, keep showing the last copy
   fetched, and say when it was fetched.
8. Hash what an acknowledgement names from the bytes on disk, which
   `readContentFiles` in `src/tree.ts` gives, and never from bytes written
   again. The hash is of the exact file, and only that tells a reader when the
   author changed the version in place. Nothing may acknowledge for the user:
   only `acknowledgement create`, which "Acknowledge" and "Confirm" run, signs one.
9. Count a vote only with `count` in `src/ballot.ts`, from everything the
   reader has, and show it through `motionViews` in `src/votes.ts`. Nothing in
   a count may depend on the order or the time that files came, so that everyone
   with the same files has the same count. A vote whose file its voter removed
   still counts from the proof that others keep of it.
10. Show a trust mark as made on the text shown only when it holds, which
   `buildThreads` works out from the hashes that `markedTexts` in
   `src/trustmark.ts` gives. An author could otherwise collect marks and then
   change the text under them. Leave out marks by anyone the user does not
   follow, and never count, sort or filter by marks: anyone can make keys.
   A new header that changes what a post says has to go in the text hash, or the
   type that has it has to be left out of `canBeMarked`. An offer is the
   exception: a mark on one is for its title and text, and does not cover its
   kind, whether it can be had, or its last day. The same holds for an event:
   a mark does not cover its times or that it is cancelled.
11. Show what you can of an item that has more than its kind may have, and say that
   part of it is not shown, as `partly` of an `Item` does for a message. An item
   that is dropped tells nobody that something is missing, and nobody can add to
   that kind later. Drop one only when what is wrong decides who wrote it, who can
   read it or what it is. Refuse an edit of the user's own that would lose the part,
   and call no sealed file spare while there is one, as `spareFiles` does: it can
   name files in a way that this version does not know. The kinds of item that still drop
   one for a header, such as an answer and a trust mark, are
   [a later question](../../../docs/plans/todo/tolerant-items.md).
12. Before you write a header that released versions drop an item for, wait until a
   release that shows the item has been out for a while. For a `title`, a `ref` or
   a `file` on a message, 1.0.0 and 1.0.1 are such versions. A header that they
   only ignore needs no wait.

## Signed

1. All content is signed by its owner. The item and profile readers in
   `src/item.ts` and `src/profile.ts` verify before returning anything.
2. Do not add a way to publish or show unsigned content. Anonymous content
   is not supported.
3. An image has no signature. The signed item names it by the hash of its
   bytes. Read one only through `readFile` or `readFileOf` in `src/tree.ts`,
   which check the hash, the size and the kind. Read
   one of a private item through `readSealedFileOf`, which opens it with the key in
   that item. The hash in its name is that of the encrypted bytes, and the file
   opens with one key only, so the name fixes the picture all the same.
4. A file belongs to the user whose key signed it and whose tree it sits in.
   Both must agree. Pass the expected key or user to `readItem` and
   `readProfile` whenever the file came from a path.

## Private

1. A response to private content is private, to the same readers, and nobody
   may make it public: its `ref` would show what it answers. Nor does its file have a
   `thread`, which would show which thread it is in. A reply or a reaction under a
   private event names that event in a `thread` sealed inside: `underEvent` of an
   `Item`, by rule 9. `writeItem` refuses any other. `audienceOf` in
   `src/private.ts` gives the readers. A new kind of response must use it.
2. Leave out an item that does not open for the user, with no placeholder and
   no count. Only a link to it says that it is private. `readTree` gives it in
   `sealed`, apart from `items`. A problem in one is for `problems`, like that of
   any file.
3. Name whoever a response or an edit leaves out, because their encryption key
   is not at hand. Never drop a reader without a word.
4. Call every private item "a private item" in a list of what is not
   published, with no title, reader or kind. Those lists are copied and shown
   to others.
5. Nothing that is public may depend on what is inside a private item: not an
   index, a file's name, a commit message or an image in `files/`. So an image of a
   private post is a sealed file, named by the hash of its encrypted bytes, and
   only the sealed post says that it uses it. To decide whether a file of the
   user's is in use, read their tree with their encryption key, and ask
   `spareFiles` in `src/tree.ts`. It calls no sealed file spare while a private item
   does not open, or a message is shown in part, because that one could use it. Call one that nothing uses a
   "file" and not an "image": nobody can tell what it holds.
6. "Published is permanent" holds for private content too. Give the warning in
   `PRIVATE_WARNING` before it is signed, and again before it is published. Add
   `PRIVATE_IMAGES_NOTE` where what is written can have images, and always before
   a publish. Leave it out for a message, the title of a group and a vote.
7. Fix the list of people when something with `member` lines is first signed, as
   in a message and a private event. Seal every later version for the same
   people with `envelopeOf`, and refuse when one cannot be reached: someone left
   out of a change would go by the old one. An answer or a reply can leave
   someone out, by rule 3.
8. Never sign a response to something that is not here, whatever its kind: it
   can have been private, and nothing here has to say so. `sameReaders` refuses
   it, so ask it who a response is for, also for a new kind of response. Here
   means in the user's tree, a connection's copy, a copy for groups or events, or
   what a check or a lookup of ghosts found. Offer no way to do it anyway, and no
   "Reply" and no "React" on a placeholder.
9. Give a response under a private event its `underEvent` with `responseOf`, and
   keep it in an edit. Ask `underEvents` in `src/underevents.ts` where a private
   response belongs. What it answers decides when that is here, and its checked
   `underEvent` only when not. Never guess from who can read it: the same people
   can have two events, or an event and a post.
10. Take the encryption key of someone who is no connection from their copy only
   for a person of the event that `keyEvent` of `underEvents` gives. Leave anyone
   else out and say so, also under that event: someone invited could otherwise
   have an answer sent to a person who is not. For an edit it goes only by the event
   that the user's own item names. The `ref` and the `thread` of someone else's
   item are claims, which a new version changes. They place an item on the
   page, and never choose who gets an edit.
11. Refuse a response to a version that is not here, as `sameReaders` does.

## Messages

What a message and a group are is under "Messages" in the
[README](../../../README.md#messages) and in the
[format](../../../docs/format.md#messages).

1. Never send a message to a part of its group. Without one person it is in
   another group, where the others would not look for it. `envelopeOf` in
   `src/verbs/envelope.ts` refuses and names the person, also for an edit.
2. Keep messages out of the feed, and out of anything else that shows posts:
   `buildThreads` in `src/feed.ts` leaves them out with `isMessage`. A message
   cannot be answered, so nothing may take one as a `ref`.
3. Let only what the user or a connection wrote make a group known, or say
   where to read someone. `groupsOf` and `firstLocation` take those people
   apart from the rest. Somebody the user does not follow could otherwise put
   the user in a group, or choose an address for the user's computer to call.
4. Write a `location` only as `publicAddress` gives it. A token in an address
   would go to everyone in the group, and nothing can take it back.
5. Order messages with `src/message.ts` everywhere. Two readers that order them
   in two ways show two conversations.
6. Take the title of a group from `title` of the `Group`, which `groupsOf` works
   out, and show a group under `groupLabel` from `src/privacy.ts`. Anyone in the
   group wrote the title, so show the people beside it. A message with a
   `groupTitle` changes the title: show it with `titleChange`, never its body,
   and offer no edit of it.
