# The nntp2 format, version 1

This is the contract between content repositories and the tools that read
and write them. Any tool that follows it can work with any content
repository. The tools in this repository are one implementation.

## Identities

A user is an Ed25519 key pair, known by their **public key**: the 32-byte
Ed25519 public key as 64 lowercase hex characters. There is no registration
and no username.

## Content repositories

Each user publishes from one git repository of their own. It holds that
user's tree and nothing else: one `<public key>/` directory, containing only
files that user signed and the images and sealed files those files name. A reader ignores any
other file in a repository.

```
<public key>/profile.txt                  who this user is, and their connections
<public key>/index.json                   what this user has published
<public key>/private-memory.txt           what their own tools remember, for them alone
<public key>/<contentid>/<version>.txt    one file for each version of an item
<public key>/files/<sha256>.<ext>         an image that an item shows
<public key>/files/<sha256>.sealed        an encrypted image that a private item shows
```

By convention the repository is named `<handle>-nntp2`, where the handle is
whatever the user calls themselves. For example, `facetcounter-test-nntp2`.
Any other name is allowed, so a reader takes nothing from it: the handle is
the one in the profile.
The handle is a convenience for people. It proves nothing, and two users can
pick the same one. Identity is always the public key.

Git can change the bytes of a file when it commits it and when it checks it
out: line endings, through `core.autocrlf` or an attributes file, and more
through the `ident`, `filter` and `working-tree-encoding` attributes. A
signed file that was changed fails verification, so a tool that uses git
has to stop this in every clone it reads or publishes from. One line in the
clone's own `.git/info/attributes` does it, and outranks every other
setting: `* -text -filter -ident -working-tree-encoding`.

## Signed files

Items and profiles share one file layout:

```
sig: <signature, 128 lowercase hex chars>
<header>: <value>
<header>: <value>

The body starts after the first blank line and runs to the end of the file.
```

1. Lines end with `\n`. The first line is `sig: ` followed by the signature.
2. The **signed bytes** are every byte after the first line.
3. `sig` is the author's Ed25519 signature of the signed bytes.
4. Each header is a name, a colon, a space and a value. Names match
   `[a-z0-9-]+`. Values are UTF-8 and hold no `\r` or `\n`. A header may
   appear more than once where its table says so.
5. The first blank line ends the headers. The body is arbitrary bytes.

The signature covers the exact bytes of the file, so there is no canonical
form to compute.

Every signed file has these two headers:

| Header   | Count | Meaning                         |
|----------|-------|---------------------------------|
| `nntp2`  | 1     | Format version: a whole number with no leading zero. This document is version `1`. |
| `author` | 1     | Public key of the owner and signer. |

### Times

`created`, `updated` and `saved` are RFC 3339 times.

1. A tool writes them in UTC, ending in `Z`: `2026-12-09T03:57:46Z`.
   Fractions of a second are allowed.
2. A reader accepts another offset, such as `+02:00`, and compares times as
   moments and not as text.
3. A time zone is never part of what is published. A reader shows a time in
   the zone of the person reading.

## Items

An item is one piece of content: a post, a response or a reaction. Each
version of an item is one signed file.

### Keys

Every version of an item has a key with three parts:

```
<public key>/<contentid>/<version>
```

1. The public key is the author's.
2. `contentid` names one piece of content. The author's tool picks it when
   the content is first created: 32 lowercase hex characters, random. It is
   unique only within that user, and it never changes across edits.
3. `version` is a whole number with no leading zero. The first version is
   `1`, and each edit adds 1. When the author removes a version that was
   published, its number is not used again, because responses may name it. The
   next edit takes a higher one, so numbers can be missing in a tree.

The key is also the file's path, with `.txt` added. Writing a key is
idempotent: publishing the same version twice writes the same bytes to the
same place, unless the author brought the file forward to a newer version of
the format in between.

### Headers

```
sig: <signature>
nntp2: 1
author: <public key>
id: <contentid>
version: 2
created: 2026-12-09T03:57:46Z
type: text/markdown
title: Hello
ref: <public key>/<contentid>
thread: <public key>/<contentid>

The body.
```

| Header    | Count | Meaning                                                  |
|-----------|-------|----------------------------------------------------------|
| `id`      | 1     | Content id.                                              |
| `version` | 1     | Version of this content, starting at 1.                  |
| `created` | 1     | When this version was made, as claimed by the author. See "Times". |
| `type`    | 1     | Media type of the body. `application/x-nntp2-reaction` for a reaction, `application/x-nntp2-answer` for an answer, `application/x-nntp2-ack` for an acknowledgement, `application/x-nntp2-trustmark` for a trust mark, and `application/x-nntp2-private` for a private item. `application/x-nntp2-message`, for a message, occurs only inside a private item. `application/x-nntp2-motion`, `application/x-nntp2-vote` and `application/x-nntp2-result` are under "Votes". |
| `title`   | 0–1   | Display title.                                           |
| `ref`     | 0+    | An item this one responds to.                            |
| `thread`  | 0–1   | The post that started the thread this response is in: `<public key>/<contentid>`. Inside a private item, the private event it is under. See "Threads". |
| `file`    | 0–4   | An image this item may show: `<sha256>.<ext>`. See "Files". Inside a private item it has another form, as "Sealed files" says. |
| `tag`     | 0–8   | A topic the author puts this item under. See "Tags". |
| `feed`    | 0–1   | `photos` on a photo, `offers` on an offer, `events` on an event. See "Photos", "Offers" and "Events". |
| `offer`   | 0–1   | The kind of an offer. See "Offers". |
| `until`   | 0–1   | When an offer ends. See "Offers". |
| `available` | 0–1 | `no` on an offer that cannot be had now. See "Offers". |
| `when`    | 0–1   | When an event starts. See "Events". |
| `ends`    | 0–1   | When an event is over. See "Events". |
| `cancelled` | 0–1 | `yes` on an event that is called off. See "Events". |

The key is inside the signed bytes, so a valid file cannot be passed off as
a different item, a different version, or another user's work.

### References and responses

A reference takes one of two forms:

```
<public key>/<contentid>              the content, whatever its latest version is
<public key>/<contentid>/<version>    one version of it
```

A response is an ordinary item with one or more `ref` headers. It belongs to
the responder, is signed by the responder, and lives in the responder's own
tree. The author of the original has no say over it and does not need to
know about it.

### Threads

A response may say which thread it is in, with a `thread` header that names
the post at its top: `<public key>/<contentid>`, with no version. A thread
belongs to the post, whichever version. The header is the author's claim, and
it does not change what the response answers: the first `ref` says that.

Rules for writers:

1. A response to a post names that post. An event is such a post, also one that
   is attached to an offer, which starts a thread of its own although it has a
   `ref` and a `thread`: a response to it names the event, and not the offer.
   See "Events".
2. A response to any other response copies the `thread` of what it answers, as
   the writer has it. With none to copy, it has none.
3. An edit keeps it, as it keeps each `ref`.
4. A private item never has it in its file. It would show which thread a private
   response is in.
5. A private reply or reaction under a private event, at any depth, names that
   event in a `thread` sealed inside, when everyone who can read the response is
   among the people of the event. It is allowed there because only they can open
   it, and they have the event. It is needed because someone who is invited can
   lack what the response answers: the author may be a person they do not follow.
   Nothing else would say where the response belongs. When the event is not
   here, copy the `thread` sealed in what you answer, if it has one: nobody
   without the event can check it, and the branch stays together.
6. No other private item has a `thread` inside: not a response under a private
   post, not an answer, and not an acknowledgement, a trust mark, a message, a
   vote or a result.

Rules for readers:

1. Ignore it when it is malformed, when there are several, when the item has
   no `ref`, and on a reaction, an answer, an acknowledgement, a trust mark, a
   message, a vote and a result. Ignore one in the file of a private item, and
   use one sealed inside only as rules 4 to 6 say. None of these makes the
   item invalid.
2. Use it only while the chain of `ref` headers from the response to a post
   has a gap. Where the chain is whole, the chain decides. The chain ends at an
   event of an offer, as it does at a post.
3. It lets a reader place a response under a post when the item it answers is
   missing, such as a reply by someone the reader does not follow. Two
   responses to one missing item that name different posts place neither.
4. One sealed inside a private reply or reaction names a private event. Use it
   only when what the response answers is missing, or is here and does not open
   for the user. When that is here and opens, it decides. Take it only when the event is here, and the author of the
   response and everyone in its `to` are among the people of the event: the
   header is the author's claim. The response then goes under the event, below a
   placeholder for what is missing. Ignore a claim that fails this. A claim
   never gives an answer a reader that the item answered does not have, and never
   decides who gets an edit by someone else.
5. When the event that it names is missing too, show the response in no list of
   posts, with whatever is under it. It is about an event, and nothing here says
   which.
6. A private response with no `thread` inside may come from a tool older than this
   rule, also under a private event. Do not guess which event it is under.

### Tags

A tag is a topic that an author puts an item under. Nobody owns a tag: it is
the same tag when its characters are the same, whoever wrote it.

```
tag: bread
tag: sourdough
```

A tag is 1 to 64 characters, each of them a lowercase letter `a` to `z`, a
digit or a hyphen. Capitals are not allowed, so two tags are the same only
when their bytes are.

Rules for writers:

1. A post or a response whose type is `text/markdown`, and a message, may have up
   to 8 `tag` headers, each tag once. A message that changes the title of its
   group has none, and no other item has one.
2. A tag is on the item its author put it on, and nowhere else. A response
   does not copy the tags of what it answers.
3. An edit has the tags its author gives that version. It need not keep those
   of the version before.
4. A private item has its tags sealed inside, with its title, and none in its
   file. A tag outside would say what the item is about.

Rules for readers:

1. Ignore a `tag` that is malformed, one that repeats an earlier one, and each
   one after the eighth that is left. Ignore every `tag` on an item that
   rule 1 for writers gives none, and in the file of a private item. None of
   these makes the item invalid.
2. Use only the header. `#bread` in a body is text, and a reader may show it
   as a link to the tag when the item has that tag.
3. The tags of a piece of content are those of its latest version.

### Links to items

An author can point at another item from the words of their own. It is a
Markdown link whose address is `nntp2:` and a reference with no version:

```
Phil explains it better than I can:

[Proving overnight](nntp2:<public key>/<contentid>)
```

A link is not a response. The item that has one answers nothing with it, is
in no thread because of it, and has no `ref` for it.

Rules for writers:

1. A link is in the body of an item whose type is `text/markdown` or
   `application/x-nntp2-message`, public or private. The caption of a photo has
   none.
2. A link in a public item names a public item, by anyone. A link in a private
   item names any item, also a private one or a message. It never names a
   version: a link is to the content as it is now.
3. A link that stands alone in a paragraph asks to be shown as the item
   itself. One inside a sentence is a link in the words.

Rules for readers:

1. An address that is `nntp2:` and anything but a public key, `/` and a
   content id is not a link. The reader shows its words as text. The same
   goes for every `nntp2:` link in a body that is shown as text and not as
   Markdown.
2. A link is to the latest version that the reader has.
3. A reader may show a link that stands alone in a paragraph as a short form
   of the item: who wrote it, its title and its first words. It shows no
   link inside that short form as an item, so nothing is shown inside itself.
4. The reader shows a placeholder, as "What a reader must tolerate" says, when
   it does not have the item, when it cannot open it, and when the link is in a
   public item and names a private one, which it may be able to open. The
   placeholder says whose the item is when the reader knows a name for the key.
5. Showing a link never fetches anything. A reader may fetch the item when
   its user asks, from where the user or a connection says its author
   publishes, as rule 3 for readers under "Messages" has it.
6. A link moves nothing: not the item that has it, and not the item it names.

Rule for tools: when the author wrote what a link in a private item names, or it
is a message, tell them which readers of the item with the link cannot open it.
Everyone in a group knows who is in it. Of any other private item only its author
knows who can read it, so say nothing of one by someone else.

### Reactions

A reaction is an emoji added to a piece of content. It is an item with:

1. `type: application/x-nntp2-reaction`.
2. Exactly one `ref`.
3. No `title`.
4. A body that is one emoji: UTF-8 text of at most 64 bytes, with no
   whitespace and no control characters, that is a single grapheme
   cluster.

Rules for readers:

1. An item of this type that breaks any of those rules is treated as
   missing. It is not shown as a reply.
2. A user reacts to a piece of content at most once with each emoji. If a
   tree holds the same emoji for the same content more than once, the
   reader counts it once.
3. A reaction belongs to the content its `ref` names, whichever version
   the `ref` gives.
4. To take a reaction back, the user removes the item. As with any
   removal, copies may remain.

### Acknowledgements

An acknowledgement tells the author of an item, and everyone who follows the
one who acknowledges, that they read one version of it. The author can sign
it back with a confirmation. It is an item with:

1. `type: application/x-nntp2-ack`.
2. Exactly one `ref`, which names a version: `<public key>/<contentid>/<version>`.
3. No `title` and no `file`. A `thread` is ignored, as "Threads" says.
4. A body that is the SHA-256 of the exact bytes of the file that the `ref`
   names, as 64 lowercase hex characters and nothing else. In a
   confirmation, the body is those 64 characters, an empty line, and then
   the exact bytes of the acknowledgement it confirms: the hash, `\n\n`, and
   the copy.

What it acknowledges decides what kind it is:

| Kind | Its `ref` names | Its body |
|------|-----------------|----------|
| An acknowledgement | An item that is not an acknowledgement, by someone else | The hash |
| A confirmation | Someone else's acknowledgement of an item by the confirmer | The hash, an empty line, and that acknowledgement's file |

Rules for readers:

1. An item of this type that breaks any rule above is missing. It is not
   shown as a reply, and it does not make a thread or move one.
2. In a confirmation, the copy has to be a valid signed file: the
   acknowledgement that the `ref` names, signed by its author, whose own
   `ref` names an item by the confirmer, and whose SHA-256 is the first
   line. If not, the confirmation is missing. If the copy is valid, the
   confirmation stands even when the acknowledgement is no longer in its
   author's tree.
3. Any other chain is missing: an acknowledgement of your own item, a
   confirmation of a confirmation, or a confirmation of an acknowledgement
   of someone else's item. A reader that has the item an acknowledgement
   names, and finds an acknowledgement there, ignores it.
4. A user acknowledges one version at most once. If a tree holds two, the
   reader counts one.
5. When the reader has the version that an acknowledgement names, and the
   SHA-256 of its file is not the one in the acknowledgement, the author has
   changed that version in place. The reader says that it was another text
   of this version that was acknowledged.
6. An acknowledgement of an earlier version stays, and the reader says that
   it is of an earlier version. An edit takes no acknowledgement away.
7. To take one back, the user removes the item. Copies may remain, and a
   confirmation holds one.

An acknowledgement of a private item is private, to the same readers, as any
response to one is. So is a confirmation of a private acknowledgement. The
hash and the copy are sealed inside.

### Trust marks

A trust mark says that the one who made it believes what one text says. It is
a claim by that person, and no proof. It is about the text and not about its
author: how well someone knows a person is the `trust` of a connection. An
acknowledgement says only that someone read a version, and neither implies the
other. A trust mark is an item with:

1. `type: application/x-nntp2-trustmark`.
2. Exactly one `ref`, which names a version: `<public key>/<contentid>/<version>`.
3. No `title` and no `file`. A `thread` is ignored, as "Threads" says.
4. A body that is the text hash of that version, as 64 lowercase hex
   characters and nothing else.

The **text hash** is the SHA-256 of these, in UTF-8 and in this order:

1. The line `type: <value>`.
2. The line `title: <value>`, if there is a title.
3. The line `ref: <value>` for each `ref`, in the order of the file.
4. An empty line.
5. The exact bytes of the body.

Each line ends in one newline. For a private item, these are the inner headers
and the inner body. It is not a hash of the file, because bringing a file
forward to a newer version of the format changes its bytes and not what it says.
An image needs nothing more: the body names it by the hash of its bytes. Nor
does a sealed file: its bytes open with one key only, so its name fixes the
picture too.

Rules for readers:

1. An item of this type that breaks any rule above is missing. It is not shown
   as a reply, and it does not make a thread or move one. One that names
   content the reader does not have makes no placeholder.
2. Ignore a trust mark on your own item, on a reaction, an acknowledgement, a
   message, a motion, a vote or a result, and on another trust mark. Part of
   what a motion says is in headers that the text hash leaves out.
3. Show only those by the user and their connections, and name who made each.
   Anyone can make many keys and mark their own posts with them.
4. A person counts once for each piece of content. Their mark that holds comes
   before any other.
5. A trust mark **holds** when its `ref` names the version shown and its body is
   the text hash of that version. Any other is for another text: another
   version, or one that its author changed in place. The reader says so, and
   never shows it as a mark on the text shown.
6. To take one back, the user removes the item. Copies may remain.

A trust mark on a private item is private, to the same readers, as any
response to one is.

### Private items

A private item is one that only the readers its author chose can open. It is
in the author's repository like any other item, and anyone can check who
signed it. Its type, title, references and text are sealed inside its body.

The outer item has `type: application/x-nntp2-private` and no `title`, `ref`,
`thread`, `file` or `tag` header. Its body is bytes, in this order:

| Part     | Bytes        | What it is |
|----------|--------------|------------|
| `commit` | 32           | SHA-256 of `nntp2 private commit 1`, then the content key |
| `count`  | 1            | How many slots there are, 1 to 255 |
| `slots`  | 1168 × count | The content key, encrypted once to each reader, in random order |
| `salt`   | 32           | Random bytes, new each time anything is sealed |
| `sealed` | the rest     | The inner item, encrypted with the post key |

Text in this section that goes into a hash or a key, such as
`nntp2 private commit 1`, is ASCII with nothing before, between or after it.
The **item key** is `<public key>/<contentid>/<version>` of the outer item.

1. The content key is 32 random bytes, new for each version of an item.
2. Each reader has one slot, and the author is always a reader. A slot is the
   1,120 bytes that `MLKEM768-X25519` encapsulation gives for the reader's
   encryption key, then the content key encrypted with the slot key, 48
   bytes. "Encryption keys" under "Profiles" says whose key is whose.
3. The slot key is HKDF-SHA-256 of the shared secret from the encapsulation,
   with an empty salt. The info is `nntp2 private slot 1`, then the SHA-256
   of these three together: the item key, the 1,120 bytes, and the reader's
   encryption key as its 1,216 bytes.
4. The post key is HKDF-SHA-256 of the content key, with `salt` as the salt.
   The info is `nntp2 private post 1`, then the item key.
5. Both are 32-byte keys for AES-256-GCM with a 16-byte tag and a nonce of 12
   zero bytes. The additional data of `sealed` is every byte of the body
   before it. A slot has none.
6. A nonce of zeros is safe only because each key encrypts one thing. A tool
   must never encrypt two texts with one key. So whenever it seals, it makes a
   new `salt`.

What `sealed` holds, once decrypted, is a 4-byte length, big-endian, then that
many bytes of the inner item, then zeros up to the next power of two, and at
least 1,024 bytes in all. A tool that seals writes no more zeros than that. A
reader takes any power of two from 1,024 bytes that the length fits in, also
when a smaller one would do, and refuses any other size. It does not check that
the padding is zeros.

The inner item has the headers and the body of a signed file, divided in the
same way, with no `sig` line:

| Header  | Count | Meaning |
|---------|-------|---------|
| `nntp2` | 1     | The format version of the inner item, the same as the outer one's. |
| `type`, `title`, `ref`, `tag` | as for an item | As for an item. |
| `file`  | 0–4   | An encrypted image this item may show: `<sha256>.sealed <file key>`. See "Sealed files". |
| `to`    | 0–254 | The public key of each reader but the author. |
| `feed`, `when`, `ends`, `cancelled` | as for an event | Only in an event. See "Events". |
| `member` | 0–255 | Only in a message or an event. See "Messages" and "Events". |

A reader treats a private item as missing unless all of these hold, besides
the rules for any item:

1. `commit` is that of the content key in the reader's slot. Otherwise an
   author could make one item that shows different text to different readers.
2. The inner item keeps the rules for an item of its `type`, and that type is
   not `application/x-nntp2-private`.
3. The inner `nntp2` is the same as the outer one.
4. There is no inner `author`, `id`, `version` or `created`. The outer item
   gives them.
5. Each `to` is a public key, none is the author's, and none is given twice.
6. `count` is the number of `to` headers plus 1.

Rules for readers:

1. Try every slot. One for someone else gives a key that decrypts nothing, and
   that is not an error. One that makes decapsulation fail is nobody's: go on
   to the next. Decapsulation has to fail when the X25519 shared secret is all
   zeros, which an X25519 half of low order gives. RFC 7748 leaves that check
   open, so make it if your X25519 does not. Otherwise one program would show
   an item that another leaves out.
2. Leave out an item with no slot for the user. It is not a gap, so show no
   placeholder for it.
3. Say who can read an item in words that make it the author's claim. A slot
   does not say whose it is, so an author can name one person in `to` and
   give the slot to another. Rule 6 above only catches one more or one fewer.
   A reader can do it too, and the author cannot tell: one who publishes
   someone else's encryption key as their own sends that person what is sealed
   to them, and cannot open it themselves.
4. Never write the opened text to a file. A content repository is published.
5. A response to a private item is private, to the same readers. Its `ref`
   would otherwise show what it answers.
6. A private item shows only sealed files, as "Sealed files" says. Ignore an
   inner `file` header of any other form: a plain image in `files/` is one that
   everyone can open.
7. Ignore a `thread` in the file of a private item. One sealed inside a private
   reply or reaction names the private event it is under, as "Threads" says.

Anyone can still see that the author published something private, when, its
size to the nearest power of two, and how many can read it. It stays public
for good, and a reader's key that leaks opens everything ever sealed to it,
with the sealed files that it names. What anyone can see of those is under
"Sealed files".

There is no deniability. A reader who publishes the content key proves to
everyone what the author wrote: the author's signature covers the sealed bytes,
and `commit` ties them to that key. The reader gives away that one version, and
not their own secret.

### Messages

A message is sent to a fixed list of people, and shows apart from the rest of
what they publish. It is a private item whose inner `type` is
`application/x-nntp2-message`. Its body is Markdown in UTF-8.

Its **group** is its author and everyone in `to`, in any order. Two messages
are in the same group when those people are the same. A group has no owner and
no id in any file, and nothing creates it but its first message. Another set
of people is another group. A message can give its group a title, as
"[The title of a group](#the-title-of-a-group)" says.

```
nntp2: 1
type: application/x-nntp2-message
member: key=<public key> location=https://github.com/philLapsley/philLapsley-nntp2.git
member: key=<public key> location=https://github.com/brianKantor/brianKantor-nntp2.git
to: <public key>

The text.
```

Each `member` header says where one person in the group publishes, so that
people in it who do not follow each other can read each other. A private event
has them too, for its people. Its value is
fields, written as those of a `connection` header are:

| Field      | Count | Meaning                                        |
|------------|-------|------------------------------------------------|
| `key`      | 1     | Their public key.                              |
| `location` | 1     | Where they publish, as for a `connection`.     |

A reader treats a message as missing unless all of these hold, besides the
rules for a private item:

1. It is inside a private item.
2. It has at least one `to`.
3. There is one `member` for the author and one for each `to`, and for nobody
   else. Each is well formed. A reader ignores fields it does not know.
4. The body is UTF-8.

Rules for tools:

1. Send a message to everyone in its group or do not send it. Without one of
   them it is in another group.
2. Write `created` with milliseconds. Two messages in one second would
   otherwise change places.
3. Never write a user name, a password or a token in a `location`.
4. Write no `title`, `ref` or `file` on a message. A message answers nothing.

Rules for readers:

1. Show the messages of a group in the order of `created`, as moments in time.
   Two at the same time are in the order of their item keys, so that every
   reader has the same order. A message that was edited keeps the place of its
   earliest version that is there. Its highest version says what it is and who
   is in its group.
2. Leave out a message whose group does not have the user in it. Its author
   gave the user a slot and did not say so.
3. A `location` is the author's claim. Take from it only the tree of the
   public key beside it, and verify every file. To find someone the user does
   not have as a connection, use what the user or a connection wrote. Anyone in
   a group can write any address and any time.
4. Ignore a `title`, a `ref` and a `file` on a message, whatever they say, and
   show the message without them. A later tool may have written them. Say that
   part of the message is not shown: a reply would otherwise look as if it
   answered nothing, and words about a picture as if there were none.

#### The title of a group

A message changes the title of its group when it has one more header inside,
`group-title`. It has no `tag`. In everything else it is a message as above, and its
body is the title and nothing else.

```
nntp2: 1
type: application/x-nntp2-message
member: key=<public key> location=https://github.com/philLapsley/philLapsley-nntp2.git
member: key=<public key> location=https://github.com/brianKantor/brianKantor-nntp2.git
group-title: Bike trip
to: <public key>

Bike trip
```

A title is one line of UTF-8 with no control characters (the Unicode category
Cc). Without the white space at its ends it is 1 to 80 Unicode code points.

Rules for readers:

1. Ignore a `group-title` that is anything else, or that is there more than
   once. The message is then an ordinary one, and shows its body.
2. Show a message that changes the title as a line that says so, with who
   wrote it, and never show its body. A reader that does not know the header
   shows the body, which is the title.
3. The title of a group is that of the message with the latest `created`, as a
   moment in time, among those that change it, are there and verify. Of each
   message, the highest version counts, with its own `created`. Of two at the
   same time, the one whose item key is greater as text counts. An item key
   starts with the public key of its author. Every reader with the same
   messages then has the same title.
4. A group with no such message has no title. Name it by its people.

Anyone in the group can change the title. `created` is their claim, so someone
can write a later time and keep a title in place. To take a title back, remove
the message: the title is then what rule 3 gives without it.

### Votes

A **motion** asks a question with several options and names who may vote. A
**vote** answers it, once and for good. A **result** is one person's signature
under the whole count. Each is an item in its author's own tree, and every
reader works out the same count from them.

#### The motion

An item with `type: application/x-nntp2-motion`. Its body explains the
question in Markdown, as UTF-8, and may be empty.

```
nntp2: 1
author: <public key>
id: <contentid>
version: 1
created: 2026-12-18T09:00:00Z
type: application/x-nntp2-motion
title: What do we drink at the meeting?
option: Tea
option: Coffee
voter: key=<public key> location=https://github.com/philLapsley/philLapsley-nntp2.git
voter: key=<public key> location=https://github.com/brianKantor/brianKantor-nntp2.git required=yes
closes: 2026-12-20T12:00:00Z
quorum: 2
pass: 50

Bring a cup.
```

| Header   | Count | Meaning |
|----------|-------|---------|
| `title`  | 1     | The question. Not empty. |
| `option` | 2–20  | One option, of 1 to 200 Unicode code points. They are numbered from 1, in file order. No two are the same, byte for byte. |
| `voter`  | 2–100 | One person who may vote. No key is there twice. |
| `closes` | 1     | When voting ends. A time, as "Times" says. |
| `quorum` | 1     | How many must vote: a whole number from 1 to the number of voters. |
| `pass`   | 1     | A whole number from 50 to 99. An option passes with more than this share, in percent, of the votes that are not abstentions. |

A `voter` is fields, written as those of a `member` header are:

| Field      | Count | Meaning |
|------------|-------|---------|
| `key`      | 1     | Their public key. |
| `location` | 1     | Where they publish, as for a `member`. |
| `required` | 0–1   | `yes` when the vote is worth nothing without them. No other value. |

1. Only version 1 is a motion. A file with another version is treated as
   missing. A motion cannot be edited, or a vote could end up under other
   words; its author can remove it and start another.
2. It is public, or it is private and its author and its `to` are exactly its
   author and its voters. The author always reads it, and need not vote.
3. A `location` is the author's claim, as it is in a message, with the same
   rules for readers.

#### The ballot text

What people vote on is the **ballot text**, written one way only, as UTF-8:
the line `nntp2 ballot 1`, then these as headers of a signed file, in this
order, then a blank line and the motion's body:

1. `motion`: the motion's item key, `<public key>/<contentid>/1`.
2. `closes`, `quorum` and `pass`, as the motion has them.
3. `voter`: for each voter in file order, the public key, and then
   ` required` when the voter is.
4. `title`.
5. `option`: each option, in file order.

```
nntp2 ballot 1
motion: <public key>/<contentid>/1
closes: 2026-12-20T12:00:00Z
quorum: 2
pass: 50
voter: <public key>
voter: <public key> required
title: What do we drink at the meeting?
option: Tea
option: Coffee

Bring a cup.
```

The **ballot hash** is the SHA-256 of the ballot text, as 64 lowercase hex
characters. The text holds nothing that changes when the motion is sealed again
or brought to a newer version of the format, so neither changes the hash. A
reader can read the ballot text back, and anything else, such as another order
or another header, is not ballot text.

#### The vote

An item with `type: application/x-nntp2-vote`, with no `title`, no `file`, an
empty body, and one `ref`: the motion, with version 1.

| Header   | Count | Meaning |
|----------|-------|---------|
| `choice` | 1     | The number of an option, with no leading zero, or `abstain`. |
| `proof`  | 1     | The proof of the choice, by the author. |
| `seen`   | 0–99  | Another person's vote that the author had when they voted: fields `key`, `choice` and `proof`, as for a `member`. |

A **proof** is the Ed25519 signature, as 128 lowercase hex characters, by the
voter's key, of this ASCII text, where each line ends with a newline:
`nntp2 vote 1`, the ballot hash, the choice. A signed file starts `nntp2: `, so
no signature of a file can pass for a proof. Anyone with the ballot text can
check one, with no file from the voter: so a `seen` line shows what someone
voted after they removed their vote, and nobody can write one for a vote that
was never made.

Rules for tools:

1. Put every vote that is known in `seen`, also one known only from someone
   else's `seen`.
2. Never write a second vote on a motion after the first is published. Never
   edit or remove one that is published.

#### The result

An item with `type: application/x-nntp2-result`, with no `title` or `file`, and
one `ref` as a vote has. Its body is the ballot text.

| Header | Count | Meaning |
|--------|-------|---------|
| `vote` | 0–100 | Each vote that counts, written as `seen` is, sorted by key, one for each voter. |

Two results are the same when their `vote` headers and their bodies are.

#### Votes and results that are missing

A reader treats any of these as missing. The first three need nothing but the
item; the rest need the motion, or the ballot text from a result.

1. A vote or a result that breaks a rule in its table or above, or has a
   header that does not parse.
2. A `seen` or a `vote` whose fields do not parse.
3. A result whose `vote` headers are not sorted by key, or name a key twice.
4. A vote or a result whose author is not a voter, or whose `ref` is not the
   motion.
5. A vote whose choice is not one of the motion's, or whose proof is wrong.
6. A result whose body is not the ballot text, or one of whose `vote` headers
   names someone who is not a voter, a choice that is not one of the motion's,
   or a wrong proof.
7. A vote or a result that is public on a private motion, private on a public
   one, or private for other people than the motion.

A reader ignores a `seen` line whose proof is wrong, whose key is the author's,
or whose key is not a voter's. The rest of the vote stands.

#### Counting

Each reader counts, and stores the count nowhere. What it counts from is the
votes in the trees of the voters, every `seen` in them, and every result. Two
readers with the same files count the same, in whatever order they came.

1. A voter **voted twice** when there are right proofs of two choices by them,
   from anywhere. None of their votes count, and a reader names them. Both
   proofs are their own signatures, so nobody can do this to somebody else.
2. A vote is **in time** when a file of it has a `created` that is not after
   `closes`, when a vote that is in time has it in `seen`, or when a result
   names it. A voter can write a false `created`. Signing the result ends that.
3. Voting is **over** at `closes`, or when there is a right proof by every
   voter.
4. Of each voter's results only the newest counts: the one with the latest
   `created`, and of two at one moment the one with the greater item key. A
   result is **final** when more than half of the voters have this as the same
   result. Only one can be.
5. With a final result, the votes in it count, and no others. Otherwise a
   vote counts when it is in time and its voter did not vote twice.
6. An option **wins** when at least `quorum` votes count, every required voter
   has one of them, and it has more than `pass` percent of those that are not
   abstentions. As `pass` is at least 50, only one can. Otherwise there is no
   decision, and the reasons are: too few voted, which required voters did not,
   or that no option had enough. A tie is one of the last. An abstention counts
   toward `quorum`, and as the vote of someone who is required.
7. When the motion is gone, the ballot is the text in a result. Of two texts,
   it is the one that more of its own voters have their own file for: a vote
   whose proof is over it, or a result whose body it is. Of two with as many,
   it is the one with the lesser hash. A `seen` or a `vote` line does not count
   for this, as anyone can make keys and sign with them.

A vote is **broken** when any of these holds. A reader still counts it as
above, shows what it can, and says why, so that people who disagree can start
the vote again.

1. A voter signed a result whose body is another ballot text for the same
   motion.
2. Someone voted twice.
3. A final result leaves out a vote that one of its signers had in `seen`.

### Files

An item can show images from its author's own tree. Each is at
`<public key>/files/<sha256>.<ext>`:

1. The name is the SHA-256 of the file's bytes, as 64 lowercase hex
   characters. The extension is `jpg`, `png`, `gif` or `webp`, for a JPEG,
   PNG, GIF or WebP image. No other kind is allowed. SVG is not, because it
   can hold scripts.
2. A file is at most 5,000,000 bytes. An item names at most 4.
3. An item names each file it uses in a `file` header. The item's signature
   covers the name, and the name is the hash, so the file has no signature
   of its own. A file that no item names is not content.
4. A `text/markdown` body shows a file with a relative address:
   `![a cat](files/<sha256>.jpg)`. The text in the brackets describes the
   image.
5. Several items, and several versions of one, can name the same file.

Before an author's tool writes an image, it removes everything that is not
needed to show it, such as the place, the time, the camera and any
thumbnail. It keeps the rotation and the color profile.

Rules for readers:

1. Check that the size is within the limit, that the first bytes are those
   of the kind the extension names, and that the hash is the name. Treat a
   file that fails as missing.
2. Show an image only when the item names its file in a header. Otherwise,
   and when the file is missing, show the description in its place and keep
   the rest of the item.
3. Ignore a `file` value that does not match `<sha256>.<ext>` with one of
   these extensions, and any after the fourth. Another kind may be added
   later. One that ends in `.sealed` belongs in a private item, so ignore it
   in a public one.

#### Sealed files

An image of a private item is encrypted, and only who can open the item can
open it. It is at `<public key>/files/<sha256>.sealed`:

1. The name is the SHA-256 of the file's bytes as they are stored, which are
   the encrypted ones, as 64 lowercase hex characters. The extension is
   `sealed` for every kind of image.
2. The **file key** is 32 random bytes, new each time a tool encrypts a file.
   The same picture encrypted twice is two files with two keys.
3. The file is `commit`, which is 32 bytes, and then the encrypted bytes.
   1. `commit` is HKDF-SHA-256 of the file key, with an empty salt and the info
      `nntp2 private file commit 1`.
   2. The key that encrypts is HKDF-SHA-256 of the file key, with an empty salt
      and the info `nntp2 private file 1`. It is a 32-byte key for AES-256-GCM
      with a 16-byte tag and a nonce of 12 zero bytes. The additional data is
      `commit`.
   3. Both infos are ASCII with nothing after them.
4. `commit` ties the file to one key. AES-GCM does not: someone can make bytes
   that decrypt to one picture with one key and to another with a second. With
   `commit`, the name of a file fixes the picture, as the name of a plain image
   does. This is the "Generic Solution" in section 5.4 of Albertini and others,
   "How to Abuse and Fix Authenticated Encryption Without Key Commitment",
   USENIX Security 2022: the commitment and the encryption key are made from one
   secret by the same function, with a label for each. The paper's example uses
   SHA-256 for both, and this uses HKDF-SHA-256 for both. The `commit` of a
   private item is a plain SHA-256 beside keys made with HKDF. The paper's
   argument is not about that mix, and these bytes stay for good, so a file does
   not follow it.
5. The nonce is safe only because each key encrypts one thing. A tool must
   never encrypt a second file with a file key.
6. What is encrypted is a 4-byte length, big-endian, then that many bytes of the
   image, then zeros up to the next power of two, and at least 262,144 bytes in
   all. A reader does not check that the padding is zeros.
7. So the file is a power of two from 262,144 to 8,388,608 bytes, plus 48: 32
   for `commit` and 16 for the tag. The image in it is one that "Files" allows:
   a JPEG, PNG, GIF or WebP of at most 5,000,000 bytes. Nothing outside says
   which. An author's tool removes from it what it removes from any image,
   before it encrypts it.

A private item names each one in a `file` header of the inner item:

```
file: <sha256>.sealed <file key>
```

1. The file key is 64 lowercase hex characters, after one space. The outer item
   has no `file` header, so neither the name nor the key shows.
2. The body shows it as any image: `![a cat](files/<sha256>.sealed)`.
3. A private item names no plain image, and a public one no sealed file.
4. A later version of the item can name the same file with the same key. The
   key still encrypts one thing.
5. An author's tool writes one only for a private post or a private event. A reaction and a message
   have none.

Rules for readers:

1. Anyone can check a sealed file's name, its size and its hash. Treat one that
   fails as missing.
2. To show one, open it with the key in the header of the item that names it.
   First work out `commit` from that key. Treat the file as missing when it does
   not begin with those 32 bytes, when it does not decrypt, when the length
   inside is more than there is, when the image is over the limit, or when its
   first bytes are not those of one of the four kinds.
3. A missing one never makes the item missing. Show the description in its
   place.
4. Ignore a value of any other form. Of those left, use the first value for each
   file, and the first four files. So a second value for one file does not count
   as one of the four.
5. Never write the opened image to a file unless the user asks for one, and never
   put the key in an address, a log or an error message.
6. Do not call a sealed file unused while there is a private item by its author
   that does not open: that item could name it.

Anyone can still see that the author has a sealed file, when it was added, and
with which private item, because both come in the same publish. They see its size
to the nearest power of two, that an edit kept it, and that a removal took it
out. They do not see what kind of image it is, its exact size, its description,
who can open it, or whether two sealed files are the same picture.

### Photos

A photo is a post that is one picture with a short caption, for a feed of
pictures. It is an ordinary post with one more header, so a reader that does
not know the header shows it as a post with an image.

```
type: text/markdown
file: <sha256>.jpg
feed: photos

![two loaves on a rack](files/<sha256>.jpg)

Proving overnight was worth it.
```

Rules for writers:

1. It has `feed: photos`, `type: text/markdown`, exactly one `file`, and no
   `title`, `ref` or `thread`. It is never a private item.
2. The body is the image, as "Files" has it. Its description may be empty:
   `![](files/<sha256>.jpg)`. A caption may follow after one empty line: at
   most 280 characters, in one paragraph.
3. The image is square, and at most 1080 pixels on a side.

Rules for readers:

1. An item with `feed: photos` that keeps rule 1 and starts with its image is
   a photo. One that does not is an ordinary post, and so is one with another
   value of `feed`. Neither is invalid.
2. A reader with a feed of pictures shows a photo there and leaves it out of
   its other feeds. It shows the caption as text and not as Markdown, and
   cuts it at 280 characters.
3. It shows an image that is not square in a square, cut at the middle.
   It orders photos by the `created` of their first version, latest first.
4. The one response it shows is a heart: a reaction whose body is `❤️`,
   U+2764 U+FE0F. It shows no other reaction and no reply to a photo. Those
   are still valid items, and another reader may show them.

### Offers

An offer says that its author has something for the people who read them: a
thing to give away, a thing to lend, help with something, or something to
teach. It is an ordinary post with more headers, so a reader that does not
know them shows it as a post.

```
type: text/markdown
title: A bread tin, two pound
feed: offers
offer: lend
available: no

Collect it from me in Berkeley. I need it back within a month.
```

| Header      | Value |
|-------------|-------|
| `offer`     | The kind: 1 to 64 characters, each a lowercase letter `a` to `z`, a digit or a hyphen. `give`, `lend`, `help` and `teach` have a meaning here. |
| `available` | `no`: what is offered cannot be had now. |
| `until`     | A time, as "Times" has it. The offer has ended from that moment. |

Rules for writers:

1. It has `feed: offers`, `type: text/markdown`, one `offer`, a `title`, and
   no `ref` or `thread`. It may have `file` and `tag` headers as any post
   does. It is never a private item.
2. `give` is a thing the author gives away for good. `lend` is a thing they
   want back. `help` is work they will do, and `teach` is something they will
   show others how to do. A tool writes another kind only when its user asks
   for one.
3. The state of an offer is in its latest version. To change it, the author
   edits the offer, as "Editing and removing" has it. Nobody else can.
4. `available: no` says that the thing is given, is lent out, or that the
   author takes on no more for now. The next version without it says that
   the offer can be had again. An offer does not say who has a thing.
5. Someone who would like the help or the teaching publishes an answer to the
   offer whose body is `interested`, as "Answers" has it. A question about an
   offer is an ordinary reply.
6. The author of a `teach` can attach events to it, each a real opportunity
   to learn, by publishing events that answer it, as "Events" has it. No
   other kind has events.
7. Who gets a thing, and when, is agreed somewhere else, such as in
   "Messages". Nothing in an offer records it.

Rules for readers:

1. An item with `feed: offers` that keeps rule 1 is an offer. One that does
   not is an ordinary post. Neither is invalid. A `thread` on an item with no
   `ref` is ignored, as "Threads" has it, so an offer that has one is still an
   offer.
2. A reader with a list of offers shows an offer there and leaves it out of
   its other feeds. It shows a kind it does not know as an offer of no
   particular kind.
3. It ignores an `available` that is not `no` and an `until` that is not a
   time. Neither makes the item invalid.
4. An offer has ended when its `until` is not after the reader's own clock.
   A reader still shows an ended offer to someone who asks for those, and
   says that it has ended.
5. An offer with `available: no` has not ended. The reader says that it is
   not available.
6. On a `help` or a `teach` it shows who is interested. It shows no reaction
   on an offer. It shows the replies as a thread under the offer.
7. A reader has the answers of the people its user reads, and no others. The
   author of an offer sees the interest of someone only when the author
   reads them.
8. It orders offers by the `created` of their first version, latest first.

An offer is public, with who is interested in it.

### Events

An event says that something happens at a time, and asks who is coming. It is
an ordinary post with more headers, so a reader that does not know them shows
it as a post, or as a reply when it has a `ref`.

```
type: text/markdown
title: Shaping a loaf
feed: events
when: 2027-01-09T18:00:00Z
ends: 2027-01-09T20:00:00Z

At my place. Bring an apron.
```

| Header      | Value |
|-------------|-------|
| `when`      | A time, as "Times" has it. The event starts then. |
| `ends`      | A time, later than `when`. The event is over then. |
| `cancelled` | `yes`: the event will not happen. |

Rules for writers:

1. It has `feed: events`, `type: text/markdown`, a `title` and one `when`.
   It may have `file` and `tag` headers as any post does.
2. An event on its own has no `ref` and no `thread`.
3. An event can be attached to an offer to teach, which connects the offer
   with a real opportunity to learn. This **event of an offer** is an event as
   any other, and it has exactly one `ref`, which names a
   `teach` offer by the same author with no version, and a `thread` that
   names it too. An offer can have any number of them. A response to one
   names the event in its `thread`, as one to any event does.
4. To call an event off, the author writes a version with `cancelled: yes`,
   and leaves the item where it is, so that those who answered are told. A
   tool does not change the `when` of an event that is published: its author
   cancels it and writes another, and the answers stay with the one they
   were given to.
5. Someone who is asked publishes an answer to the event whose body is `yes`,
   `no` or `maybe`, as "Answers" has it.
6. An event can be a private item, and is then for a list of people: its
   author and everyone in its `to`. A **private event** has at least one `to`,
   and one `member` for its author and one for each `to`, and for nobody else,
   each as in a message. It has no `ref`, so an event of an offer is never
   private. Every version of it has the same people.

Rules for readers:

1. An item with `feed: events` that keeps rule 1, and rule 2 or rule 3, is an
   event. One that does not is an ordinary post or an ordinary reply. Neither
   is invalid. A `thread` on an item with no `ref` is ignored, as "Threads"
   has it, so an event on its own that has one is still an event. A reader
   that does not have what an event names cannot tell that it is an offer to
   teach. It shows the event as one on its own, and says that it is part of an
   offer that is not here.
2. It ignores an `ends` that is not a time or is not later than `when`, and a
   `cancelled` that is not `yes`.
3. An event is past when its `ends`, or its `when` if it has no `ends`, is
   before the reader's own clock.
4. A reader with a list of events shows an event there and leaves it out of
   its other feeds. It orders them by `when`, soonest first.
5. It shows the events of an offer with the offer, soonest first, and only
   those that are not past. It still shows a past one to someone who asks
   for those.
6. It shows a cancelled event that is not past, and says that it is
   cancelled. It shows the answers to it as given before that.
7. It shows who answered `yes`, `maybe` and `no`, of the people its user
   reads. It shows no reaction on an event. It shows the replies as a thread
   under the event. Those to an event of an offer are under the event and not under the offer,
   also when the offer is not here. Of a private event it shows the answers and
   the replies of all its people, also of those its user does not read.
8. A private item with `feed: events` that breaks writers' rule 6 is an
   ordinary private post, or a private reply when it has a `ref`. It is never
   invalid for that.
9. It leaves out a private event whose people do not have the user among them,
   as it does a message.
10. The `location` of a `member` is the author's claim, with the rules that a
   message has for one. A reader takes a private event only from the user or a
   connection, and leaves out one by anybody else. A stranger could otherwise
   choose addresses for the user's computer to read.

### Answers

An answer is one word that a user gives to an offer or an event. It is an
item with:

1. `type: application/x-nntp2-answer`.
2. Exactly one `ref`, with no version.
3. No `title` or `file`.
4. A body that is one word and nothing else: 1 to 64 characters, each a
   lowercase letter `a` to `z`, a digit or a hyphen. Four words have a meaning
   here, and a tool writes no other: `interested`, `yes`, `no` and `maybe`.

Rules for readers:

1. An item of this type that breaks any of those rules is treated as
   missing. It is not shown as a reply, and it does not make a thread or
   move one. A `tag` on an answer is ignored, as "Tags" has it, and the
   answer still counts.
2. `interested` is an answer to an offer whose kind is `help` or `teach`.
   `yes`, `no` and `maybe` are answers to an event. An answer to anything
   else, or with the wrong one of these four for what it answers, is treated
   as missing.
3. A user has one answer to a piece of content. To change it, they publish
   the next version of the same item. If a tree holds more than one for the
   same content, the reader uses the one whose latest version has the latest
   `created`. Of those with the same `created`, it uses the one whose content
   id sorts last.
4. A word that the reader does not know may have been added after it was
   made. An answer with one is valid and has its place in rule 3, and when it
   is the one used, the reader counts no answer by that user. A later version
   with such a word so takes the earlier answer back: the user has changed
   their mind, whatever the word means.
5. An answer to something public is public, and one to a private event is
   private. A writer seals it to all the people of the event. When a tool lacks
   the encryption key of one of them, it can leave them out, and it says so to
   its user. A reader treats any other answer as missing: a private one to
   something public, which it would show beside the public ones, where nothing
   says that only some can see it, a public one to a private event, and one by
   someone who is not among the event's people.
6. To take an answer back, the user removes the item. As with any removal,
   copies may remain.
7. An answer belongs to the content, whichever version that is at. It stays
   when the offer or the event is edited, and when an event is cancelled.

### Editing and removing

A user's tree is theirs. They may change or remove anything in it at any time.

1. To edit, publish the next version. Earlier versions may stay or go.
2. To remove, delete the files, with each image that no other version of
   anything names. This changes what the repository serves
   from now on. It does not reach copies other people already have, and the
   repository's git history still holds every version that was pushed.
3. Nothing stops a user from rewriting a published version in place. The
   signature shows that the author wrote what is there now. It does not show
   that this is what was there before.

## Profiles

`profile.txt` is what a user says about themselves, and their connections:
the public keys whose content they pull. It is a signed file with no `id`
or `version` header, which is what tells it apart from an item.

```
sig: <signature>
nntp2: 1
author: <public key>
handle: facetcounter-test
updated: 2026-12-09T18:00:00Z
connection: key=<public key> type=pull location=git@github.com:facetcounter/philLapsley-nntp2.git handle=philLapsley alias=phil

Free text about the user goes in the body.
```

| Header       | Count | Meaning                                                    |
|--------------|-------|------------------------------------------------------------|
| `handle`     | 0–1   | What the user calls themselves.                            |
| `updated`    | 1     | When this profile was signed. See "Times". A reader prefers the newest profile it has seen. |
| `connection` | 0+    | A connection. See below.                                   |
| `encrypt`    | 0–1   | What others encrypt to, for this user to read. See "Encryption keys". |
| `location`   | 0–1   | Where the user publishes now, once they have moved. See "Moving". |

1. A handle is 1 to 64 letters, digits, `.`, `_` or `-`, and does not start
   with a dot, so it is safe as a directory name.
2. The body is UTF-8 text.

### Connections

A `connection` header says "I pull content from this public key, from this
location". It is signed, it lives in the repository of the person making
it, and they withdraw it by deleting the line.

Its value is fields of the form `name=value`, separated by single spaces.
A value is not empty and holds no spaces. A field splits at its first `=`,
so a value may contain `=`.

| Field      | Count | Meaning                                                     |
|------------|-------|-------------------------------------------------------------|
| `key`      | 1     | Their public key.                                           |
| `type`     | 1     | The kind of connection, matching `[a-z0-9-]+`.              |
| `location` | 1     | Where anyone can read them: a git URL, or a static host.    |
| `handle`   | 0–1   | What their profile called them when the connection was made. |
| `alias`    | 0–1   | A name the profile's owner gives them.                      |
| `trust`    | 0–1   | How far the owner knows and trusts them, from 1 to 5.       |

1. A field name matches `[a-z0-9-]+` and appears at most once.
2. `handle` and `alias` follow the rules for a handle.
3. A public key appears in at most one `connection` header.
4. The one type so far is `pull`: the owner added the connection, and the
   other user did nothing. A reader treats a type it does not know as
   `pull`.
5. A reader ignores fields it does not know. A tool that rewrites the
   profile keeps them.
6. A reader reads a `location` anonymously, with no sign-in. It reads an
   address on github.com in SSH form, such as `git@github.com:<account>/<name>.git`,
   over HTTPS at `https://github.com/<account>/<name>.git`. The profile keeps
   the address as it was written. When the user there has moved, "Moving" says
   how a line gets the new address.
7. `trust` is one digit: 1, knows them slightly; 2, casually; 3, solidly;
   4, well; 5, has known and trusted them for a long time. With no `trust`,
   the owner says nothing about it, which is not a low step. A reader ignores
   any other value, and the line stays valid. It is the owner's opinion, and
   no proof of whose key it is.

#### A static host

A user can publish their tree as plain files on any host that serves them over
HTTPS. Their `location` is then:

```
files+https://<address>/
```

1. The user's tree is at `https://<address>/<public key>/`. The address ends
   with `/`, and may have a path and a port.
2. It has no user name, password, `?`, `#` or `\` in it. A reader does not
   read one that is malformed, or that starts with `files+` and anything other
   than `https://`. Any address that does not start with `files+` is a git URL.
3. The address does not say whose tree is there. The public key in the same
   line does.
4. A host cannot list its files, so the tree must have an index, as "The
   index" says. A reader fetches the index, and then the files that it names. It
   verifies each of them as it would any other: the host is trusted for nothing.
5. A file whose hash is not the one in the index can come from an old cache. A
   reader does not take it for the newest, and looks again later.
6. A reader keeps the profile it has when the one there does not verify, or has
   an earlier `updated`. A host could otherwise bring back an old one.
7. The address and the names in the index are someone else's. A reader follows
   no redirect, reads no address on its own computer or network, and stops at a
   size of its choice.

### Moving

A user is their public key and not an address, so moving to another place, of
any kind, breaks no `ref`. People who read the user still have the old address in their
`connection` lines. A `location` header says "this is where I publish now":

```
location: https://codeberg.org/philLapsley/philLapsley-nntp2.git
```

1. Its value is an address as in the `location` of a `connection` header: not
   empty, with no spaces, and one that anyone can read with no sign-in. It
   never holds a user name, a password or a token. A user who never moved has
   no such header.
2. A reader ignores one that is malformed or is given twice, and keeps the
   rest of the profile.
3. A tool keeps it whenever it signs the profile again. The old place should
   stay, with the header in it: people who have not read it since the move
   find the user through it. A static host has the files of one commit and no
   history, and that is enough: its profile has the header.
4. A user has moved when the verified profile at the address in a
   `connection` line names another address. Two addresses on github.com are the
   same when they name the same repository, in HTTPS or SSH form and without
   regard to case. Two addresses of static hosts are the same when their hosts
   are the same without regard to case, and their paths are the same. An
   address of a static host and a git URL are never the same: the user moved
   when one names the other.
5. A reader tells its user, and does not read the new address until that user
   asks. Reading it tells a host that the user did not choose who is reading,
   and the `connection` line is that user's own signed statement. It then reads
   the address over HTTPS only: whoever wrote it could otherwise name a file or
   a program on the reader's computer.
6. Before it changes a `connection` line, it checks that the new place has
   one valid profile, for the public key in the line, whose `updated` is not
   before that of the profile it has. A host could otherwise bring back an old
   one. It changes `location` in the line and nothing else.
7. Anyone can keep a copy of a user's repository, and the signatures in it are
   valid. An address that the user's own profile does not name is therefore no
   sign that they publish there.

### Encryption keys

An `encrypt` header is what others seal private items to, so that this user
can open them. Its value is a number, a space and the key as 2,432 lowercase
hex characters: `encrypt: 1 <1,216 bytes>`.

1. The key pair is `MLKEM768-X25519`: ML-KEM-768 and X25519 together, which
   holds as long as either one does. It is the one in section 4.2 of
   [draft-irtf-cfrg-concrete-hybrid-kems-04](https://www.ietf.org/archive/id/draft-irtf-cfrg-concrete-hybrid-kems-04.html),
   which says that it is identical to X-Wing in
   [draft-connolly-cfrg-xwing-kem-10](https://www.ietf.org/archive/id/draft-connolly-cfrg-xwing-kem-10.html).
   Both are drafts. If a later version gives other keys, ciphertexts or shared
   secrets, this format stays with these two.
2. The private key is made from a 32-byte seed, HKDF-SHA-256 of the secret of
   the user's Ed25519 key, with an empty salt and the info `nntp2 encrypt 1`.
   The number in the header is the one in that text. Only 1 is used so far.
3. A reader ignores an `encrypt` header that is malformed, is given twice, has
   another number, or has a key that nothing can be encapsulated to. It keeps
   the rest of the profile.
4. Take an encryption key only from a verified profile. Its signature is what
   ties the key to the user. It shows that the user chose the key, and not that
   they hold its private half: it can be a copy of someone else's.
5. Nobody can write privately to a user whose profile has no such header. A
   tool adds it whenever it signs a profile.

## Private memory

`private-memory.txt` is what a user's own tools remember about them, such as
their preferences. Only its author can open it. It is in their repository so
that they have it again wherever they have the repository and their key. There
is one, and each save replaces it.

```
sig: <signature>
nntp2: 1
author: <public key>
saved: 2026-12-27T18:00:00.000Z
type: application/x-nntp2-private-memory

<bytes>
```

| Header   | Count | Meaning                                                      |
|----------|-------|--------------------------------------------------------------|
| `saved`  | 1     | When this was sealed. See "Times": in UTC, ending in `Z`, with at most three digits of a second. It is later than that of the memory it was made from, but for `9999-12-31T23:59:59.999Z`, which stays. |
| `type`   | 1     | `application/x-nntp2-private-memory`.                        |

It has no `id` and no `version`, so it is no item, and no `updated`, which a
profile must have, so it is no profile.

The body has the parts of a private item's body, in the same order: `commit`,
`count`, `slots`, `salt` and `sealed`. "Private items" says what each is, and
rules 1 to 6 there for the keys hold here too, with these differences:

1. `count` is 1. The one slot is the author's, sealed to the encryption key
   that is made from their secret as "Encryption keys" says. A tool does not
   take that key from the `encrypt` header of a profile.
2. The texts are others, so that no key of a private item is ever a key of a
   memory. Each is ASCII with nothing before, between or after it:

   | For          | A private item           | The private memory              |
   |--------------|--------------------------|---------------------------------|
   | `commit`     | `nntp2 private commit 1` | `nntp2 private memory commit 1` |
   | the slot key | `nntp2 private slot 1`   | `nntp2 private memory slot 1`   |
   | the post key | `nntp2 private post 1`   | `nntp2 private memory post 1`   |

3. Where a private item uses its item key, the memory uses
   `<public key>/private-memory.txt`, then the value of the `saved` header byte
   for byte as it is in the file, with nothing between them. The public key is
   the author's.
4. The content key and the `salt` are both new each time a memory is sealed.
   Nothing keeps a content key from one time to the next.
5. What `sealed` holds, once decrypted, is a 4-byte length, big-endian, then
   that many bytes of JSON in UTF-8, then zeros up to the next multiple of
   10,240 bytes: at least 10,240 in all, and at most 1,024,000. A reader does
   not check that the padding is zeros.

The author's tool opens a memory only when all of these hold, and checks them
in this order:

1. `sig` is a valid signature of the signed bytes under the user's own public
   key. The `author` header is not what it is checked against.
2. It is stored at `<public key>/private-memory.txt`, with that same key.
3. `nntp2` is a version the tool knows, and `author` is that same key.
4. `type` is the one above, and there is no `id`, `version` or `updated`
   header.
5. `saved` is there once and is an RFC 3339 time in UTC that ends in `Z`, with at
   most three digits of a second, and is not after `9999-12-31T23:59:59.999Z`. It is part of what the keys are made of, and
   not every platform can make a key of a longer one.
6. `sealed` is a 16-byte tag and a whole number of steps of 10,240 bytes, from
   1 to 100.
7. `count` is 1.

After that, `commit` must be that of the content key in the slot, as in a
private item.

The JSON is one object, with a member for each part of the memory. All parts
are optional:

| Part          | What it is                                                       |
|---------------|------------------------------------------------------------------|
| `preferences` | An object with a string for each preference. Their names are the tool's. |
| `stopped`     | An array with the id of each group that the user stopped reading. |
| `fetched`     | An object with a member for each connection, by public key. Its `last` is the time of the last fetch that brought something, and its `before`, if there is one, that of the fetch before it that did. The first copy of a connection counts as one. Someone the user no longer follows has no member. |
| `opened`      | An object with a time for each page of the tool that had something new when the user opened it. The time is that of the last fetch, from anyone, that had brought something by then. The names of the pages are the tool's. |
| `publishing`  | What the user chose about publishing, on any of their computers. An object with `when`, whose `value` is `"at-once"` or `"on-demand"`, and `privateImageBytes`, whose `value` is the most bytes of an image in a private post, a whole number from 262144 to 5000000. Each has `chosen` beside its `value`, the time of the choice, written as `saved` is. Either can be missing. |

Rules for the author's tools:

1. Keep a part that you do not know, and write it back unchanged. So a new part
   needs no change to the format.
2. Treat a part of the wrong shape as absent, and read the others. A name in
   the object can be anything, also `__proto__`, so never let one reach the
   prototype of an object.
3. While you run, do not go back to a memory whose `saved` is earlier than that
   of one you opened. A new process has nothing to compare with, so it cannot
   notice, and takes the one that is there. Whoever can write to the repository
   can put back an earlier memory in this way, and can neither read nor make
   one. They can also take the memory away: a new process that finds none starts
   an empty one, and says nothing. [signed-index](docs/plans/todo/signed-index.md) is about
   closing that.
4. Of two memories, from two computers of the user, keep the one with the later
   `saved`, whole, but for `publishing`. Of each choice in that part, keep the one
   with the later `chosen`, whichever memory it is in. With equal times, keep
   `"on-demand"` and the smaller number. Give a new choice the clock's time, or one
   millisecond after the `chosen` that it replaces when that is not before it. A
   choice from before choices had a time has `0000-01-01T00:00:00.000Z`.
   The index does not name the memory, so it does not tell that another computer
   published one. Read the memory that is there before you put another in its place.
   Publishing cannot be undone, so publish nothing by yourself when there is no memory,
   when it cannot be used, or when this part has the wrong shape.
5. Never open one that the user did not sign. Do not write over a file that you
   cannot use, whether or not they signed it: when they did and its `nntp2` is
   newer than you know, leave it, and otherwise say so and ask the user first.
6. Seal it again for each publish, also when nothing in it changed, so that
   the file does not show whether it did, while the clock is right. Give the
   published one the first whole second that is not before the clock's time and
   is after the last `saved`. Give any other save the clock's time, or one
   millisecond after the last `saved` when that is not before it. Two publishes
   while the clock is behind then differ by one second, after any number of
   changes up to 999. That does not hold for the first of them after a
   memory that was published with a part of a second, as early versions of nntp2
   did: a change can then show, once.
   A clock that is wrong can still show that something changed: after a change
   while it was ahead, the next `saved` is more than a second later than its
   publish.
7. Never write the opened text to a content repository, which is published, or to
   a log or an error. The one part that a tool may keep a copy of elsewhere is
   which look and themes the user chose, for a page that has to be drawn before
   the memory is read.

`index.json` does not list it, and a reader other than its author ignores it.
An nntp2 from before there was a private memory does not: it says that a file in
the tree fails verification, and shows the rest. It publishes nothing from a
repository that holds one until it is updated.
Anyone can see that there is one, when it was sealed, and how much it holds in
steps of 10,240 bytes. Every version that was published stays in the history of
a git repository, and a key that leaks opens all of them.

## The index

`index.json` lists every file in a user's tree with its hash. Static hosts
cannot list directories, so the index is how a reader finds a user's items
over HTTP, and fetches only what changed. It is JSON in UTF-8:

```json
{
  "nntp2": 1,
  "author": "<public key>",
  "profile": "<sha256>",
  "items": {
    "<contentid>": {
      "versions": { "1": "<sha256>", "2": "<sha256>" },
      "created": "2026-12-09T03:57:46Z",
      "type": "text/markdown",
      "title": "Hello",
      "refs": ["<public key>/<contentid>/1"],
      "tags": ["bread"]
    }
  },
  "files": ["<sha256>.jpg"]
}
```

1. `nntp2` is the format version, as a number. A reader that meets a newer one
   than it knows says that its user has to update.
2. Each `<sha256>` is the hash of the whole file, the `sig` line too, as 64
   lowercase hex characters. `profile` is that of `profile.txt`, and each
   member of `versions` is that of `<contentid>/<version>.txt`.
3. `files` has the name of each image and each sealed file in `files/`. The name
   is its hash. Nothing says which private item a sealed file belongs to.
4. `created`, `type`, `title`, `refs` and `tags` are those of the latest
   version, where `refs` has each `ref` value in order, and `tags` each tag
   that a reader would use, in order. `title`, `refs` and `tags` are left out
   when the item has none. For a private item they are the outer ones, so
   there is no `title`, `refs` or `tags`.
5. A reader can sort, thread and find a tag by those before it fetches an
   item. It shows nothing from them alone: they are claims until the item is
   fetched and verified.
6. A reader checks every public key, content id, version, file name and hash
   before it uses one in a path or an address. It ignores members it does not
   know, and a file of another kind.
7. The same tree always gives the same bytes, so a tool can tell a stale index
   by comparing. Content ids and file names are in order, versions are in
   order by number, and the other members are in the order above. Each member
   and each value in a list is on a line of its own, with two spaces of indent
   for each level, and one newline ends the file. Text is escaped only where
   JSON requires it. An `items` or `files` with nothing in it is `{}` or `[]`.

The index is derived from the items and is not signed. A reader verifies
each item it fetches. An index can leave items out or point at files that
are gone, but it cannot forge an item. It can always be made again from the
tree, so an author's tool writes it whenever it publishes, and brings one that
is missing or stale up to date then.

## Verifying

Reject an item unless all of these hold:

1. It parses as a signed file, with each required header present once.
2. `nntp2` is a version the reader knows.
3. `sig` is a valid signature of the signed bytes under the `author` key.
4. It is stored at `<author>/<id>/<version>.txt`.
5. `created` is an RFC 3339 time and every `ref` is well formed.
6. If it is private, its outer headers and the length of its body are as
   "Private items" says. Anyone can check this much without opening it.

Reject a profile unless all of these hold:

1. It parses as a signed file, with each required header present once.
2. `nntp2` is a version the reader knows.
3. `sig` is a valid signature of the signed bytes under the `author` key.
4. It is stored at `<author>/profile.txt`.
5. It has no `id` header.
6. `updated` is an RFC 3339 time, and the handle and every `connection` header
   are well formed.

The rules for a private memory are in "Private memory". Only its author checks
them, and nobody else says anything about one that breaks them.

A reader treats a rejected file as missing. When the only thing wrong is that
`nntp2` is newer than it knows, it also says that its user has to update to
read everything that author publishes. It checks the signature first, so that
a forged file cannot make it say so.

## What a reader must tolerate

A user may change or remove anything at any time, so a reader must expect
gaps. None of these is an error, and none of them may stop the rest of a
page or thread from showing:

1. A referenced user is unknown to the reader, or their repository cannot be
   reached.
2. A referenced content id is not in the user's tree.
3. A referenced version is gone, though other versions exist. The reader may
   offer the latest version and must say that it is a different one.
4. An index lists a file that is missing.
5. A profile is missing, or lists a connection whose repository is gone.
6. A file fails verification.
7. An image or a sealed file that an item names is missing, or is not what its
   name says, or a sealed one does not open.
8. A private item has a slot for the reader and breaks a rule under "Private
   items", so it counts as missing.
9. A motion is gone, though votes and results for it are there. A result still
   holds its ballot text.
10. A vote is gone, though someone else has it in `seen` or a result names it.
11. Someone else's `private-memory.txt` is missing, or is not as "Private
    memory" says. It is not for the reader, so this is the one case with no
    placeholder and no message.
12. A message has a `title`, a `ref` or a `file`, which this format gives none.
    What the reader says of the part it does not show, as "Messages" has it, is
    the placeholder.

In each case the reader shows a placeholder for what is missing and keeps
everything it does have, including responses to a missing item.

## Changing the format

1. Readers ignore headers they do not know. Unknown headers are still
   covered by the signature.
2. The format grows by adding optional headers and new `type` values. A file
   that was valid before such a change is valid after it.
3. A change that would make an older reader misread a file uses a new value
   in the `nntp2` header. A reader rejects a version newer than it knows, and
   reads every older one: it checks the signature over the bytes as they are,
   then takes what the file says forward in memory, one version at a time.
   The same file then says the same to every reader of the newest version.
4. Some parts are the same in every version, so that any reader can check who
   signed a file and which version it is: the `sig` line and what it covers,
   how headers and the body are divided, the `nntp2`, `author`, `id` and
   `version` headers, the kind of key, and the paths of profiles and items.
5. An author may bring their own files forward: each is signed again in the
   newest version at the same path, with the same `id`, `version` and
   `created`, so every `ref` to it still works. A profile gets a new
   `updated`. Readers who have not updated cannot read the new files, so a
   tool does this only when the author asks, except that a profile is
   written in the newest version whenever it changes.
6. A private item is taken forward as a whole. A reader opens it first, joins
   the outer `id`, `version` and `created` to the inner headers and body, and
   takes that forward as it would a public item. An older outer body is never
   changed. A reader for whom it does not open leaves it out, as always.
7. When an author brings a private item forward, `commit`, `count` and `slots`
   stay as they are, byte for byte, and `salt` is new. So exactly the same
   people can read it, and the author needs nobody's encryption key. A change
   of version never alters `to`, and a tool refuses to write one that did. The
   old bytes stay in the repository's history, so this protects nothing.
8. What the sealed parts look like does not change with the `nntp2` version. A
   different way of sealing needs a new `type`.
9. A private memory is not taken forward by changing its headers: `saved` is
   in its keys. Its author's tool opens it, and seals and signs it anew in the
   newest version. The `nntp2` header is also the version of what is inside. A
   file in a newer version than the tool knows stays as it is.

## Open questions

1. **Anonymous content.** All content is signed, so all of it has an author.
   Publishing without one is not supported.
2. **What private items give away.** That one exists, when, its size and how
   many can read it. Hiding more of that is the subject of
   [signal](docs/plans/todo/signal.md), and sending to a large group without a
   slot for each person is [group keys](docs/plans/todo/group-keys.md). Images
   in private items are not defined either.
3. **Pinning exact content.** A version number does not prove the content is
   unchanged. A reference could also carry a hash of the version it was
   written against, so a reader can tell when the original was rewritten.
   An acknowledgement is the first to carry one: its body is the SHA-256 of
   the file it names. See "Acknowledgements". A trust mark carries one of the
   text alone, which a newer version of the format does not change. See "Trust
   marks". A `ref` itself still has none.
4. **Lost or stolen keys.** There is no rotation or revocation. The key is
   the account.
5. **Finding strangers.** Your connections' profiles say where their
   connections publish. A `ref` to anyone further away names a public key
   with no location.
6. **Connection types.** Only `pull` exists. A type for a connection both
   sides have made is not defined yet. It can be added as a new `type` value
   or a new field.
