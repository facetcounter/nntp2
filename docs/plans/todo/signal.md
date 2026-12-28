# Signal

Decide what nntp2 does about signal: what an onlooker learns from the fact
that something happened, when its content cannot be read. Encryption hides
what was said. It does not hide that something was said, by whom, when, how
much, or to how many, and a content repository is public and keeps its
history for good.

**For now the rule is: accept it and say so.** nntp2 does nothing to hide
signal. It tells the user plainly what shows, and never says that
encryption does more than hide the content. Everything below is for
later.

This is a design question for the whole system and not one feature. Every
action that is private, now or later, gives off some signal, and
[private-posts](../done/private-posts.md) lists its own under "What it
does not do".

## Who is looking

1. Anyone, at any time, now or years later: they read the public
   repositories and their history.
2. The host: it also sees who pushes and who fetches, from where and when.
3. A connection: they see all of the above, and can open what was
   encrypted to them.

## What they can learn

1. **That it happened, and when.** A private item is a file with a
   `created` time, in a commit with a time, pushed at a time.
2. **Who is talking to whom.** Two people who each publish something
   private within minutes of each other, again and again, are in a
   conversation. No header says so. The times do.
3. **Who is in a group.** One private post followed by small private items
   from the same few people shows who could read it.
4. **How much, and what kind.** The size, to a power of two. A reaction is
   always the smallest size.
5. **How many readers.** The number of slots.
6. **That it was edited or removed.** Versions and deletions are in the
   tree and in the history.
7. **Who could be the reader at all.** Connections are public, and so is
   who has an encryption key.
8. **Who reads whom, and when.** The host sees each fetch. A fetch straight
   after someone publishes, or straight before a reply, is a signal too.

[publish-modes](../done/publish-modes.md) bears on 1, 2 and 8: continuous mode
publishes and pulls at the moment the user acts, which makes the times
exact. On demand blurs them without trying to.

## What can be done

There are four kinds of answer, and each signal can have a different one.

1. **Accept it and say so.** Tell the user plainly what shows:
   [encryption-explainers](../done/encryption-explainers.md).
2. **Blur it.** Make the signal coarser: round the time, publish in
   batches, pad the size and the number of slots to a few fixed steps,
   make every kind of private item look alike.
3. **Cover it.** Publish private items that nobody can open, so that real
   ones are among others. It works only if most people do it, and every
   one stays in the repository for good.
4. **Move it.** Keep private content somewhere other than the public
   repository. That hides it from onlookers and shows it to a host, and it
   is no longer "static files, public, signed".

## Ideas to weigh

These are not decided and not designed. Each is written down so that it is
not lost.

1. **One large padded file.** In place of a file for each private item,
   one file of a fixed or stepped size for each recipient, or one for all
   of them, encrypted to the recipient's key, and written again whenever
   anything in it changes. An onlooker sees that the file changed and
   nothing about how many items are in it, how large they are or what kind.
   It is a strong form of "blur it". To weigh: the times it changes still
   show; git keeps every old copy, so the history grows by the whole file
   each time; a file for each recipient shows how many recipients there
   are and, unless it is unnamed, who; and encryption is to a separate
   encryption key, never the public key itself, as "Signing and encryption
   use separate keys" in the
   [keys-and-encryption skill](../../../.claude/skills/keys-and-encryption/SKILL.md)
   says.
2. **A secure exchange of public keys.** Today a connection is public: the
   line in the profile names the key, and the encryption key is in the
   profile for anyone. If two people could exchange keys without that
   showing, an onlooker would not know who could be the reader, which is
   signal 7, the widest one. To weigh: the reader works from public
   connections, so a hidden one needs another way to say whom to pull
   from; and the exchange itself has to happen somewhere.
3. **A server that brokers the exchanges.** A server could carry private
   items or key exchanges between people, so that none of it is in a
   public repository. It is the "move it" answer. Onlookers then learn
   nothing, and the server learns who talks to whom and when, unless more
   is done to hide that from it too. To weigh: nntp2 is "no server to
   trust", so this would have to be a server trusted for delivery and for
   nothing else, anyone could run one, and public content would not
   depend on it.

## Open questions

1. Whom nntp2 means to protect against: the passer-by, the host, or
   someone who watches everything for years? The answers differ a lot in
   cost.
2. For each signal above, which of the four answers.
3. Whether blurring is on for everyone, with no setting. A user who blurs
   alone stands out.
4. Whether hiding the time is worth what it costs the reader: a feed
   ordered by a rounded time, and a private reply that arrives late.
5. Whether connections stay public. They are the widest signal there is,
   and the reader needs them to work.
6. Whether every plan that adds a private action must list what an
   onlooker learns from it, as a section of the plan and a rule in the
   plans skill.

Private posts do not wait for these answers. What is published before a
change keeps its signal for good, and we accept that.
