# Group messages

## Goal

A user can send a message to a fixed list of people: one other person, which
makes it a chat, or many, which makes it a group. The reader shows every
message sent among exactly those people in one list, in the order of their
times, apart from the feed. Whoever starts it is connected with everyone in
it. The others need not follow each other.

## Design

A message is a [private item](../../docs/format.md#private-items), sealed as a
[private post](../done/private-posts.md) is. Nothing in `src/seal.ts` changes.

### What a group is

1. A group is its set of people: the author of a message and everyone it is
   addressed to, whatever order they are listed in. Two messages are in the
   same group when those sets are the same. A chat is a group of two, and
   nothing else about it is different.
2. A group has no name, owner or id of its own, and no item creates it. The
   first message to a set of people starts it, and every reader works the
   group out from the messages. Where the code and the page need an id, it is
   the SHA-256, in hex, of the public keys of everyone in it, sorted and
   joined with a newline. It is never published.
3. Another set of people is another group. Adding or leaving out one person
   starts with no history, and the app shows no link between the two.
4. A message goes to the whole group or is not sent. When the app has no
   encryption key for someone in it, it names them and refuses. Leaving them
   out would put the message in a different group. An edit refuses in the
   same way, and `leaveOut` does not change that for a message.
5. A user can start a group only with people they are connected with, both
   ways: each is in the other's profile, as the copies on disk have it. So
   everyone in it fetches the first message, and nobody gets one from a
   stranger. For anyone else, the app says who has to add whom first. Once
   the user can see a message in the group, this is not asked again.
6. A group does not change, so nobody leaves it. A user can stop reading one,
   and start again: see "Stop reading a group".

### The message

An item with `type: application/x-nntp2-message`, only ever inside a private
item. Its body is Markdown in UTF-8. Besides `to`, the inner item has these
headers:

| Header   | Count | Meaning |
|----------|-------|---------|
| `member` | 2-255 | `key=<public key> location=<location>`: where one person in the group publishes |

1. The value of `member` is written and read as that of a `connection` header
   is, by the code in `src/profile.ts`. Fields a reader does not know are
   ignored.
2. There is one for the author and one for each `to`, and for nobody else.
3. A message has at least one `to`, and no `title`, `ref` or `file`. It
   answers nothing: there are no threads, and no placeholder for a message
   that is not there, because nothing points at one.
4. A reader treats a message that breaks a rule here as missing, and so it
   does one in an item that is not private.
5. `created` has milliseconds, because two messages sent in one second would
   otherwise change places. `now` in `src/signed.ts` gets a way to keep them.
6. This is a new `type`, so the format stays at version 1. An nntp2 from
   before this shows a message in its feed as a private item of a type it
   cannot show. Nothing can be done about that.

### What the author writes in `member`

1. Their own line has the address people read them at, `location` in
   `Status`. With none, the app refuses to send, and says to set it.
2. The line for a connection has the `location` in the author's profile, and
   the line for anyone else has the location "Where to read someone" gives.
3. Each goes through `publicAddress` in `src/githubaddress.ts` first, so that
   no user name, password or token is sent to the group. When it gives none,
   as for an SSH address on a host other than GitHub, nobody could read that
   person, and the app names them and refuses.

### Order

1. Messages are ordered by `created`, compared as moments in time. Two with
   the same time are ordered by item key, so every reader shows the same
   order.
2. An edited message keeps the place of its earliest version that is there,
   and is marked as edited.
3. The times are their authors' claims. A wrong clock puts a message in the
   wrong place, and we accept that.
4. Times are in UTC in the file, the server and the API. The page shows them
   in the reader's time zone, as the
   [timestamps skill](../../.claude/skills/timestamps/SKILL.md) says.

### Which groups a user sees

1. A group is **known** when the user or one of their connections wrote a
   message in it that the user can open. Only the user's own tree and the
   copies of their connections are looked at for this.
2. For a known group, the messages come from the tree of everyone in it. A
   message in the copy of someone who is not a connection counts only when
   its group is known already. So a stranger in one group cannot put the user
   in another one, and one pass over the trees is enough.
3. A group goes when its last known message does, such as after the user
   removes the connection who started it and never wrote in it.
4. Messages never show in the feed. `buildFeed` leaves them out, and so does
   anything else that reads the feed's items.

### Copies of people who are not connections

1. The reader fetches from every person in each group the user reads, whether
   or not they are a connection. Being in a group does not make anyone a
   connection: the profile does not change, and their public posts stay out
   of the feed. Nothing but their profile and their messages in known groups
   is read from such a copy.
2. These copies are in `members.dir`: a new setting, `members` by default,
   beside `connections`, with the variable `NNTP2_MEMBERS_DIR`. Each is a
   shallow clone, `--depth=1`, in a folder named by the whole public key. It
   is a cache, and deleting it loses nothing but what nobody serves any more.
3. `checkConnectionsDir` in `src/config.ts` checks the new setting too. It is
   refused when it is, holds or is inside `me/`, the connections directory or
   the code's own files, as `connections.dir` is.
4. The [ghosts](ghosts.md) plan keeps copies of the same shape for another
   purpose, in a directory of its own. Whichever of the two is built second
   uses the first one's functions for making, updating and deleting a copy,
   in a file that names neither. The directories stay apart, because each
   deletes what it does not need.
5. A fetch deletes the copy of anyone who is in no group the user reads, or
   who has become a connection. It deletes only folders whose name is a
   public key.
6. Copies are read anonymously, with the checks, the time limit and the rules
   of a connection's. 4 are read at once, and at most 100 in one fetch, those
   of the groups with the latest messages first. The rest get a warning. A
   message can name 254 people, and one person must not be able to keep a
   user's computer busy.
7. One person who cannot be reached is a warning on the group. The messages
   of the others still show, and so do those in an earlier copy.

### Where to read someone

1. For a connection, the location in the user's own profile, and the copy that
   is there already. Nothing in a message changes it.
2. Anyone else is recorded when the app first sees them in a known group: the
   app copies their repository, and the address of that copy is the record.
   From then on they are read there.
3. The first address is the one for them in the earliest message that the user
   or a connection wrote, in any known group. What anyone else wrote is never
   used, not even what the person says about themselves. So somebody in the
   group whom the user does not follow cannot choose an address, whatever time
   they put on a message.
4. Until a copy has been made, each fetch works the address out again in the
   same way. Deleting the copies therefore loses nothing.
5. A later message can give another address. Nothing follows it yet:
   [member-address-changes](../todo/member-address-changes.md). Someone who
   moved can be read again by adding them as a connection.
6. A location is a claim by whoever wrote the message. The reader takes from
   it only the tree of that public key, and checks every signature. So a
   wrong location can hide messages and cannot forge them.
7. Reading someone's repository tells its host that someone at the user's
   address read it. Here the user or a connection gave the address. The page
   says so where a group is first opened, as "What shows to others" below does.

### Stop reading a group

1. The app puts the group under "Not reading", with its name and no messages,
   and stops fetching from the people it knows only through that group. A
   connection in it is still fetched, as any connection is.
2. "Read it again" undoes it. The next fetch brings what was missed.
3. Sending to a group the user stopped reading is refused, and says to read it
   again first.
4. The choice is a list of group ids, one on each line, in the file
   `nntp2-stopped` in git's own directory for `me/`, where the lock is too. It
   is never published, and the others are not told. It does not follow the
   user to another computer. When it is lost, the group shows again and
   nothing else happens. It is the one exception to rule 3 of "Content
   repositories outlive the tools" in the structure skill, because it cannot
   be rebuilt, and publishing it would tell the others.

### Names

1. A person in a group has the name the user gives them, from `feedNames`.
2. Someone who is not a connection has the name one of the user's connections
   has for them, and it is said to be theirs: "brianKantor, as Phil follows
   them". With none, it is the start of their public key. The handle in their
   own profile is never shown as their name, as "Trust" in the README says.
3. A group is named by the people in it but the user, in the order of their
   names: "philLapsley and brianKantor".

### The verbs

| Verb | Reads or changes | Input | Result | Command | Route |
|------|------------------|-------|--------|---------|-------|
| `group list` | reads | none | `Groups` | `group list` | `GET /api/group/list` |
| `group pull` | changes the copies, network | none | `Groups` | `group pull` | `POST /api/group/pull` |
| `group stop` | changes | `with` | `Groups` | `group stop --with <who>...` | `POST /api/group/stop` |
| `group resume` | changes | `with` | `Groups` | `group resume --with <who>...` | `POST /api/group/resume` |
| `message create` | changes | `with`, `text` | `SentMessage` | `message create --with <who>... [-m <text>]` | `POST /api/message/create` |

1. `with` is everyone in the group but the user, each by the name or public
   key of a connection, or by the public key of someone in a known group. It
   may not be empty or name the user.
2. `Groups` has every known group, the one with the latest message first. Each
   has its `id`, its `people` with their names and where a name comes from,
   whether the user is reading it, its `messages` in order, and `warnings`.
   For a group the user stopped reading, `messages` is empty.
3. `SentMessage` has the `key` of the message, `groups`, and `started`, true
   when it was the first in its group. The command and the page then say
   "This starts a group with philLapsley and brianKantor.", so that a slip in
   the list does not go unseen.
4. `group pull` works from the copies of connections as they are, and does not
   fetch those. "Fetch" in the app runs `connection pull` and then
   `group pull`, because the first is what makes a new group known.
5. `item edit` and `item remove` work on a message. An edit writes `member`
   again. Their result gets `groups` when the item is a message. `reply
   create` and `reaction create` refuse one: "a message cannot be answered.
   Send another to the same group."

### The app

1. A page, `#/messages`, is linked from the top as "Messages". The groups are
   on the left, and the open one is on the right, at `#/messages/<id>`.
   `usePage` takes the id from the address.
2. "New message" has a box for each connection, as "Private" under "Post"
   has. One that cannot be chosen says why: "brianKantor has to add you
   first", "Add them first", or that they have no encryption key. Choosing
   exactly the people of a known group opens that group.
3. The open group has its name, who is in it, its warnings, the messages with
   the oldest at the top, and a box to write in with "Send". A message is
   Markdown, drawn as a post is. The user's own have "Edit" and "Remove".
4. Beside someone who is not a connection is "Add connection", with the
   address filled in.
5. "Stop reading" asks first, and says what it does and that the others are
   not told.
6. "Send" signs the message. It is published with "Publish", as everything is,
   and until then it is marked "Not published yet". In the list of what is not
   published it is "a message", in the "Private" section, with no text and no
   name. `what` in `publishState` says so.
7. Before the first message to a group, the page says what `PRIVATE_WARNING`
   says.
8. A new message does not move the focus. The list is a list, and what "Fetch"
   brought is announced, as the accessibility skill asks.

### What shows to others

1. Outsiders can see that a few people publish private items in turn, and how
   many can read each one. We accept that, and [signal](../todo/signal.md) is
   where it would change. Who is in the group and where they publish are
   sealed.
2. Everyone in a group learns where everyone else in it publishes.
3. Each message has a slot of 1,168 bytes for each person, as a private post
   does. [Group keys](../todo/group-keys.md) is for large groups.
4. The cryptography is that of private posts, which nobody has reviewed yet:
   [private-posts-review](../ready/private-posts-review.md). This plan does not wait
   for it.

### Left out

1. Reactions to messages, images in them, and a title.
2. Fetching and publishing without being asked. The setting will come out of
   other plans: [publish-modes](../ready/publish-modes.md).
3. Which messages are new since the user last looked, and telling them that
   one has come.

## Steps

1. The message and `member` in `docs/format.md`.
2. `src/message.ts`, with no Node code: the rules for a message, the group of
   a message and its id, which groups are known, where to read someone, and
   the order. `readItem` and `writeItem` in `src/item.ts` hold messages to the
   rules. `buildFeed` leaves them out.
3. `members.dir` with its check, and the copies.
4. `nntp2-stopped`.
5. The verbs, their commands and their routes, `item edit` and `item remove`,
   the refusals, and "a message" in `publishState`.
6. The app.
7. The walkthrough, then the documents.

## Tests

1. **The message:** one that is written reads back. One with no `to`, a
   `title`, a `ref`, a `member` too many, too few or twice, or outside a
   private item, is missing. None of these stops the rest.
2. **The file** holds no text, member or location that anyone outside can
   read.
3. **The group:** the order of `to` does not matter. One more or one fewer
   person is another group.
4. **The order:** by moment and not as text, with milliseconds and without,
   and with an offset. The same time goes by item key. An edit keeps its
   place, also after version 1 is removed.
5. **Starting:** refused when either has not added the other, and says which.
   In a group that is known, sending works after a connection is removed.
6. **Encryption keys:** sending and editing are refused when one person's key
   is missing, and name them.
7. **Strangers:** with Phil connected to both others, and Brian and
   facetcounter-test not to each other, all three read everything after a
   fetch. Brian's public posts are not in the feed of facetcounter-test. A
   message Brian sent in another group does not make that group known.
8. **Where to read someone:** the earliest message by the user or a connection
   decides, also when someone else's has an earlier time. Once there is a copy,
   another address in a later message changes nothing. A connection is always
   read from the profile.
9. **A wrong location** with another key's tree, or none, shows nothing from
   it, makes no copy and warns on that group.
10. **The copies:** only folders named by a public key are deleted. One goes
    when its person becomes a connection or is in no group that is read.
    `members.dir` is refused where `connections.dir` is. No more than 100 are
    read.
11. **Stopping:** the group has no messages, its strangers are not fetched, and
    sending is refused. Resuming brings it back. The file is not in what a
    publish sends, and losing it only shows the group again.
12. **`member`** never has a user name, a password or a token in it.
13. **An upgrade** with a trial changeset keeps `to` and `member`.
14. **The list of what is not published** says "a message", and gives no text
    or name.
15. **The app:** the reasons someone cannot be chosen, that a known set opens
    its group, "Not published yet", and the accessibility tests for the page.

## Docs and skills

1. `docs/format.md`: "Messages", after "Private items".
2. README: the commands, "Messages" beside "Private posts", `members.dir` under
   "Configuration", "The local app", and the file list.
3. `docs/walkthrough.md` and `scripts/walkthrough.ts`, two scenarios:
   1. Phil and Brian send each other messages. facetcounter-test, connected to
      both, sees nothing.
   2. Brian and facetcounter-test are not connected, and Phil is with both.
      Phil starts a group with them, each answers, and all three see the same
      list in the same order. facetcounter-test then stops reading it.
4. Skills: content, for the new type; connections, for the copies; structure,
   for `nntp2-stopped` and its exception; verbs, app and commands.
5. The site: `site/verbs.ts`, and the groups page, out of the future tense.
6. [group-votes](../ready/group-votes.md): its first open question is answered
   by `members.dir`.

## Done when

`npm run walkthrough` passes with the two new scenarios, and `npm run check`
passes.

## Result

Built as planned. The message and its rules are in `src/message.ts`, the
copies in `src/copies.ts` and `src/groups.ts`, the choice to stop reading in
`src/own/stopped.ts`, and the verbs in `src/verbs/group.ts` and
`src/verbs/message.ts`. The page is `app/web/Messages.tsx` and
`app/web/Group.tsx`, with `useNewMessage.ts`, `useMessageActions.ts` and
`useVisited.ts` beside them. The tests are in `test/message.test.ts`,
`test/stopped.test.ts`, `test/groups.test.ts` and
`app/web/Messages.test.tsx`. The walkthrough has two new scenarios, 31 and 32.

What differs from the plan:

1. [Ghosts](ghosts.md) was built first. Its functions for a copy moved to
   `src/copies.ts`, which both use. As for a ghost, only an HTTPS address is
   read.
2. The list of what is not published says "a private item", and not "a
   message". It says so for everything private, private posts too, so that the
   word does not give away which kind it is.
3. Choosing exactly the people of a known group in "New message" does not open
   that group by itself. It says that there is one, with a link, and a message
   sent there goes to it. Someone who ticks one person on the way to two would
   otherwise be taken away from the form.
4. "Add them first" is said of the people in the user's groups who are not
   connections. They are listed in "New message" after the connections.
5. `SentMessage` also has the id of the `group`, so that the page can open it,
   and `notes`, as a private post has.
6. A message whose group does not have the user in it is left out. Its author
   gave the user a slot and did not say so.
7. The highest version of a message decides which group it is in. Nothing in
   nntp2 writes a version for other people.
8. People left out because there are more than 100 get the same kind of warning
   on the group as someone who could not be read.
9. What happens when someone's address changes is left for later:
   [member-address-changes](../todo/member-address-changes.md).
