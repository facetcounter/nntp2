# Group messages

A user can send a message to a fixed list of people: one other person, which
makes it a chat, or many, which makes it a group. The reader shows every
message sent among exactly those people in one list, in the order of their
times, apart from the feed. Whoever starts it is connected with everyone in
it. The others need not follow each other.

## Decided

### What a group is

1. A group is its set of people: the author of a message and everyone it is
   addressed to, whatever order they are listed in. Two messages are in the
   same group when those sets are the same. A chat is a group of two, and
   nothing else about it is different.
2. A group has no name, owner or id of its own, and no item creates it. The
   first message to a set of people starts it, and every reader works the
   group out from the messages.
3. Another set of people is another group. Adding or leaving out one person
   starts with no history, and the app shows no link between the two.
4. A message goes to the whole group or is not sent. When the app has no
   encryption key for someone in it, it names them and refuses. Leaving them
   out would put the message in a different group.
5. A user can start a group only with people they are connected with, both
   ways: each is in the other's profile. So everyone in it fetches the first
   message, and nobody gets one from a stranger. For anyone else, the app says
   who has to add whom first.
6. A group does not change, so nobody leaves it. A user can stop reading one:
   their app hides it, and stops fetching from the people it knows only
   through that group. They can start reading it again. The choice is kept on
   their computer, outside `me/`, and is never published. The others are not
   told.

### Messages

1. A message is a [private item](../../docs/format.md#private-items) whose
   inner `type` is a new one for messages. It has its own type so that it
   stays out of the feed, and a private post to the same people stays in it.
2. A message answers nothing. It has no `ref` and no `title`, there are no
   threads, and the reader shows no placeholder for a message it lacks,
   because nothing points at one.
3. Messages are ordered by `created`, compared as moments in time. Two with
   the same time are ordered by item key, so every reader shows the same
   order. `created` on a message has milliseconds, because two sent in one
   second would otherwise change places.
4. An edited message keeps the place of its first version.
5. Messages have no reactions in the first version.
6. The times are their authors' claims. A wrong clock puts a message in the
   wrong place, and we accept that.
7. Times are in UTC in the file, the server and the API. The page shows them
   in the reader's time zone, as the
   [timestamps skill](../../.claude/skills/timestamps/SKILL.md) says.

### Fetching from everyone in the group

1. The reader fetches from every person in each of the user's groups, whether
   or not they are a connection. Once a group has started,
   nobody has to follow anyone to read or to write.
2. So each message says, inside the sealed part, where every person in the
   group publishes, the author included: a public key and a location. Without
   it, a reader could not find someone they do not follow.
3. A location in a message is a claim by its author. The reader takes from it
   only the tree of that public key, and checks every signature, so a wrong
   location can hide messages and cannot forge them. For a connection, the
   location in the user's own profile is used instead.
4. For someone who is not a connection, the reader uses the location in that
   person's own latest message, or the one in the message that started the
   group, whichever message is newer. What anyone else's message says about
   them is not used.
5. Being in a group does not make anyone a connection. The profile does not
   change, and the public posts of someone the user does not follow stay out
   of the feed.
6. Copies of people who are not connections are a cache in a directory of
   their own. The connections directory holds only what the profile lists,
   and a fetch deletes everything else in it.
7. One person who cannot be reached is a warning on the group. The messages
   of the others still show.

### What shows to others

1. Outsiders can see that a few people publish private items in turn, and how
   many can read each one. We accept that, and [signal](signal.md) is where it
   would change. Who is in the group and where they publish are sealed.
2. Each message has a slot of 1,168 bytes for each person, as a private post
   does. [Group keys](group-keys.md) is for large groups.
3. Whether the app fetches and publishes on its own is the user's choice. The
   setting will come out of other plans, not this one.
