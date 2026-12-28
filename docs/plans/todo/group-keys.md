# Group keys

An author can write privately to many people, often, while who those people
are changes. A message is encrypted once, with a key of the author's that the
readers already have, in place of once for each reader.

[Private posts](../done/private-posts.md) gives every item a slot of 1,168
bytes for each reader. That is right for a post to a few people. In a group
of 50, every message and every reaction is about 60 KB, a thousand of them
are about 60 MB, every member fetches all of it, and git keeps it for good.

## Decided

1. Readers change because people do. Anyone can stop following anyone at any
   time, and nothing can stop them or has to agree to it.
2. So there is no member list that everyone shares. Each author says who
   their own messages are for, and each reader says whom they pull.
3. Writing privately to someone who does not follow the author is fine. A
   reader who stops following stays a reader until the author chooses
   otherwise, and the app does not leave them out or suggest it. They can
   open the messages if they follow the author again.
4. A [group message](../done/group-messages.md) is different: its list of people is
   fixed and everyone in it has the same one. So one key for each author in
   each group is enough, and it is never replaced because people change:
   other people are another group.

## Where it could start

This is a direction to weigh, not a decision.

1. Each author makes a key of their own and publishes it once, in their own
   tree, with a slot for each reader. Their messages then carry no slots and
   name that key.
2. The author adds a reader: they give them a slot for the key in use, or
   make a new key, if the new reader is not to read what came before.
3. The author leaves a reader out: they make a new key without them. What that
   person could read, they can keep.

In a group of 50 where everyone writes, the keys come to about 3 MB in all,
and about 60 KB more each time one author makes a new one. A short message is
about 1 KB.

## Open questions

1. Who a reply is for, when the author of the post and the one who replies
   have different readers. A [private post](../done/private-posts.md) sends
   it to the readers of the post.
2. Whether a new reader can read what came before.
3. What a reader shows for a message whose key it has not fetched.
4. How often keys are replaced when nobody is left out. A leaked key opens
   everything sent with it.
5. What an onlooker learns. Messages that name the same key plainly have the
   same readers: [signal](signal.md).
6. How an upgrade of the format seals old messages again, and what happens to
   one whose key is gone.
7. Whether a published design, such as the sender keys of group messengers,
   can be followed in place of one of our own.
8. The number of readers above which this is used in place of private posts.
