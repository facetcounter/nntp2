# Sanitizers: one gate that every file passes

After: format-specification

A file can be signed by its author and still hold what makes no sense, shows a
reader something other than what was written, or bends the page: a character
that turns text around, a creation date in the future that keeps a post on
top, one reply that sits under every thread. Today each is caught where
someone thought of it, or not at all. This work puts one gate in front of
everything nntp2 signs, validates and fetches. A file that breaks a rule is
refused when it is written. When it is fetched, nothing of its author is
loaded, and they get a skull and crossbones, "☠", beside their name.

This file is not ready to build. It holds what is decided, the design as far
as it goes, and what is still open. It waits for
[format-specification](format-specification.md), which says what each field
may hold: the gate checks every field against that.

## Goal

1. Whatever the user writes, in a box of the app or with a command, is checked
   before it is signed, and a refusal says which rule and where.
2. Whatever a fetch brings, from a connection, a ghost, someone in a group or
   a voter, is checked before any of it is shown.
3. The feed, the threads, the groups, the votes, search and the page get only
   what passed. None of them has a special case for a far date, a hidden
   character or a file that is too large.
4. Someone who publishes a file that breaks a rule is shown with a skull and
   crossbones, and nothing of theirs shows until the file is gone.

## Decided

The user said 1 to 4 on 2026-12-26 about
[group-titles](../done/group-titles.md), and the rest on the same day while
planning this.

1. There is one list of these things, and a check for each.
2. Characters that show nothing, that turn the direction of text around, and
   line separators such as U+2028 are on the list. They are refused "in every
   single verb and incoming fetches".
3. A time far in the future or far in the past on an item is on the list. It
   covers `created` on a change of a group's title, where the latest one wins.
4. A connection whose feed starts to hold such things gets a skull and
   crossbones, "☠", beside their name.
5. The work is about more than characters. It has two sets of rules, at one
   gate:
   1. What each field may hold. This is "not a lock on the format but a
      description of the current format types and their restrictions", and
      has a stub of its own, [format-specification](format-specification.md).
   2. What a file may not do to the view, though every field is well formed.
      "There are things someone could do to their files that distort the view
      in the reader. It doesn't make sense to make the reader try to figure
      this out (for example, posts with a far future creation date)."
6. The gate runs in four places: a box in the app while it is edited, a
   command, the validation of a file, and what a fetch brings.
7. A fetched file that breaks any rule "gets a skull and crossbones and no
   content loaded". Nothing of its author is loaded while their copy holds
   such a file. Every rule blocks. "We can make some rules non-blocking
   later."
8. The gate "runs on anything fetched from them": a connection, a ghost,
   someone in a group whom the user does not follow, a voter.
9. Any `created` in the future breaks a rule, with one minute allowed for
   clocks that differ.
10. A `created` older than its author's profile breaks a rule. What that is
    measured against is open question 1.
11. The limits on size and number are strict. The amounts are under "What a
    file may not do" below.
12. The user's own older items that a new rule refuses stop a publish, as any
    broken file of theirs does today, and one press writes the next version
    with the fault taken out and removes the versions that hold it.
13. Everything a person writes takes any language. A title is not ASCII. A
    tag, a handle and an alias take any script. `handle` itself is widened,
    with no second header, and a reader that has not updated loses sight of
    whoever uses one.
14. The names of headers and fields in a file are never in another language.
    A person is shown them through a dictionary:
    [field-words](field-words.md).
15. What a refusal says, when the skull appears and goes, where it shows and
    what a press on it does are a stub of their own:
    [violations](violations.md).
16. A flood of ordinary posts, and text written to look like a line of the
    app, are not rules about a file. Each has a stub:
    [post-floods](post-floods.md) and [imitated-app-text](imitated-app-text.md).
17. Whether this stays one plan or becomes several is put off.

## Design

### What is checked today, and where

Every signed file is read through `readItem` in `src/item.ts` or `readProfile`
in `src/profile.ts`, which both call `readSigned` in `src/signed.ts` first.
Every one is written through `writeItem` or the profile's writer, which call
`writeSigned`. So there are two places for a check on one file, and both run
in Node and in a browser.

| What | Checked today | Where |
|------|---------------|-------|
| A header's value | UTF-8, and no `\r` or `\n` | `parseContent`, `formatContent` in `src/signed.ts` |
| A header's name | `[a-z0-9-]+` | the same |
| A body | nothing: "arbitrary bytes" | |
| `created`, `updated` | an RFC 3339 time, any year | `time` in `src/signed.ts` |
| `title` of a post | at most one, any characters, any length | `optional` in `src/signed.ts`; a verb refuses a line break in `titleField` |
| `group-title` | one line, no Cc, 1 to 80 code points | `groupTitleProblem` in `src/message.ts` |
| A tag | `[a-z0-9-]{1,64}`, at most 8 | `src/tags.ts` |
| A handle, an alias | `[A-Za-z0-9][A-Za-z0-9._-]{0,63}` | `HANDLE` in `src/profile.ts` |
| A `location` | no white space and no Cc | `LOCATION` in `src/profile.ts` |
| A reaction | one emoji, at most 64 bytes, no white space or Cc | `isEmoji` in `src/item.ts` |
| `ref` | each well formed; any number of them | `contentOf` in `src/item.ts` |
| The size of a signed file | nothing: `read` in `src/tree.ts` reads all of it | |
| A text that a verb takes | at most 64 × 1024 characters | `MAX_TEXT` in `src/verbs/input.ts` |
| An image | at most 5,000,000 bytes, first bytes, hash; pixels only for a photo | `readFile` in `src/tree.ts`, `src/image.ts` |
| A link in Markdown | only `https`, `http` and `mailto`; the address is the hover text | `safeUrl`, `link` in `app/web/Markdown.ts` |
| What a command prints | Cc but `\n` and `\t` replaced | `clean` in `src/cli.ts` |
| Whose name is shown | the user's own line, never a stranger's profile | `feedNames` in `src/feed.ts` |

Three more facts decide the design:

1. A file in the user's own tree that fails a check stops every publish:
   `publishState` in `src/own/publish.ts` makes each of `tree.problems` a
   problem.
2. A connection's files that fail are counted in a warning on that
   connection, in `src/connections.ts`, from `Problem` in `src/views.ts`. A
   file in a newer format has `newer: true` and is counted apart.
3. Counting a vote uses a vote's `created` only against the motion's
   `closes`, and a count must be the same for everyone with the same files,
   as "Reading other people's content" in the `content` skill says.

### The gate

1. One file holds the rules, beside the format code, with no Node module, so
   that `app/web/` can call the same functions that `src/` does. Each rule
   has a name, which is what a message and the skull's list give.
2. A rule about one file is checked in `readItem` and `readProfile`, after
   the signature and after `checkFormat`, and for a private item after it is
   opened, on what is inside. It throws `Violation`, which extends
   `InvalidFile` and holds the rule's name. `problem` in `src/tree.ts` puts
   the name on the `Problem`, as it puts `newer`.
3. Only a file that verifies as its author's can break a rule. One whose
   signature fails is missing, as today, and marks nobody: a file that
   anybody could have made must not get someone a skull.
4. A file in a newer format is not judged. It gives `NewerFormat` first, as
   today: a newer format may allow what this one does not.
5. The same rules run in `writeItem` and in the profile's writer before
   anything is signed, and throw. A verb runs them in `input` and refuses
   with the rule and the place. A box in the app runs them as the user types.
   What these say is in [violations](violations.md).
6. A rule about several files, such as how many versions an item has, is
   checked in `readTree`, over the files that passed alone.
7. The size of a signed file is checked before it is read: with `lstat` in
   `src/tree.ts`, and as the limit that `fetchFile` stops at on a static
   host.
8. A rule that needs the time takes the clock as an argument, as
   `buildThreads` takes `clock`. It is the reader's own computer, when it
   reads. Nothing is stored about what broke a rule or when: it is worked out
   from the copy each time, as "Content repositories outlive the tools" in
   the `structure` skill asks.

### What happens to someone whose file breaks a rule

1. While a copy holds one file by its owner that verifies and breaks a rule,
   nothing from that copy is given to the feed, the threads, the groups, the
   messages or search: `readTrees` and what reads a ghost's or a member's copy
   give no items for that person.
2. They stay in the list of connections, under the name in the user's own
   line, with the skull. So does a person in a group, in the list of its
   people.
3. It ends when their copy no longer holds such a file: they removed it, or,
   for a time in the future, the time came.
4. What a reply to one of their items shows is what it shows today for an item
   that is missing.
5. Whether their votes still count is open question 2.

### What each field may hold

This is [format-specification](format-specification.md). What is known for it
is there and in `runs/ui-review/sanitizers-characters.md` of the development
context, which gives the characters as lists of code points, checked against
the data files of Unicode 18. The gate takes its rules for fields from that
work and adds none of its own.

### What a file may not do

Each is a rule of the gate. "Refused" means for a verb, and "breaks a rule"
means for a file that is validated or fetched.

| # | Rule | What goes wrong for a reader without it | Limit |
|---|------|------------------------------------------|-------|
| 1 | `created` of an item is not in the future | The post stays on top of the feed, the message at the end of a conversation, and the title of a group in place | at most 1 minute after the reader's clock |
| 2 | `updated` of a profile is not in the future | A reader prefers the newest profile, so no later one replaces it | the same |
| 3 | `created` is not older than its author's profile | A message appears above what a person has read, as if said long ago | open question 1 |
| 4 | An item answers few others | One file shows as a reply under every thread | at most 16 `ref` |
| 5 | One person reacts to one item a few times | A row of hundreds of emoji | at most 8 reactions |
| 6 | An item has a bounded number of versions | A reader reads every one | at most 1000, as `MOST_VERSIONS` in `src/since.ts` |
| 7 | A signed file is small | It is read whole into memory | at most 1 MiB (1,048,576 bytes) |
| 8 | A text takes no more room than it has words | Marks stacked on a letter cover the lines around it; thousands of line breaks push the page away | at most 16 marks in a row; line breaks: open question 6 |
| 9 | `when`, `ends` and `until` are not absurdly far | An event in the year 9999 | at most 10 years after the reader's clock |
| 10 | A link's words do not name another address than its target | "bank.example" leads elsewhere | open question 7 |
| 11 | An image is small in pixels too | The browser unpacks far more than the file's bytes | at most 8192 a side, read with `imageSize` |
| 12 | A time has few digits of a second, in every field that holds one | `time` in `src/signed.ts` takes any number, for `created`, `updated` and `saved`. The crypto review of #224 found that no key can be made with a long `saved` | at most 3 digits, as the format says of `saved` now |

How 1 MiB was reached: a text of 64 × 1024 characters is at most 262,144
bytes, a private item pads that to the next power of two, and 255 slots and
the lines of a result add under 100,000.

None of these amounts is tested against real use.

### The user's own files

1. A file of the user's that breaks a rule is a problem of `publishState`, so
   nothing is published while it is there. That is already how a broken file
   of theirs is treated.
2. Beside the problem is one press, and one command, that writes the next
   version of the item with the fault taken out and removes the versions that
   hold it, through `editOwnItem` and `removeOwnVersion`. It says, as every
   removal does, that copies may remain.
3. For a profile it signs the profile again.
4. For a fault that cannot be taken out, such as too many `ref` headers, it
   says what is wrong and offers "Remove".
5. A private item of the user's own that does not open for them breaks a rule.
   It is a problem of `publishState` of its own, with "Remove". Any place that
   meets one runs the gate again, and shows its result in place of words of its
   own: a removal that keeps a file because of such an item, and a publish that
   finds a sealed file that only such an item could use. The user decided this
   on 2026-12-27, about [private-images](../ready/private-images.md). Until the
   gate is built, `unusedProblem` in `src/own/publish.ts` stands in for it with
   words of its own, and the gate replaces those.

## Steps

Not final: they depend on the open questions and on the specification.

1. `docs/format.md`: the changes under "Docs and skills", in the same commit
   as this plan when it moves to `ready/`.
2. The file of rules, with the rules about one file, and `Violation`.
3. `readItem`, `readProfile` and the writers call it. `Problem` gets the
   rule's name.
4. The size before reading, in `src/tree.ts` and for a static host.
5. The rules about several files, in `readTree`.
6. Nothing loaded from a copy that holds a violation: `readTrees`,
   `src/copies.ts`, `src/groups.ts`, `src/ghosts.ts`.
7. The verbs: each text, title and time through the gate in `input`.
8. The app: each box through the same functions.
9. The user's own files: the problem, the press and the command.
10. Check that no file in `test/formats/` breaks a rule. One that does cannot
    be changed, so the rule or the plan has to.
11. Tests, the walkthrough, the docs and the skills.

## Tests

1. For each rule: a file just inside the limit is read, and one just outside
   gives `Violation` with that rule's name.
2. A file with a bad signature that would break a rule gives no violation.
3. A file in a newer format that would break a rule gives `NewerFormat`.
4. A private item that breaks a rule inside gives a violation for whoever can
   open it, and nothing for anyone else.
5. A copy with one violation gives no items, and its owner is still listed.
   With the file removed, their items are back.
6. A `created` two minutes ahead breaks the rule, and thirty seconds ahead
   does not. With the clock moved past it, it no longer does.
7. A message that changes a group's title with a `created` in the future does
   not hold the title.
8. Each verb refuses each rule with a `Refused` that names it, and writes no
   file.
9. A file of the user's that breaks a rule stops a publish, and the fix
   writes a version that passes and removes the old ones.
10. A file over 1 MiB is not read into memory: the test gives one far larger
    and checks that it is refused by its size alone.

## Docs and skills

`docs/format.md`, exactly:

1. A new section before "Verifying", "What a file may not do", with the table
   above as rules, each with its limit, and the sentence that a tool refuses
   to write such a file.
2. "Verifying": one more line in each list, that the file breaks no rule of
   that section and none of the specification of its fields. And after the
   lists: a reader loads nothing of an author while it has a file of theirs
   that verifies and breaks one, and tells its user so.
3. "What a reader must tolerate": one more case, an author of whom nothing is
   loaded.
4. "Times": that `created` and `updated` are not later than the reader's
   clock by more than a minute, and the rule for the past.
5. "The title of a group": the last paragraph says today that "someone can
   write a later time and keep a title in place". It becomes: a time in the
   future breaks a rule, so the latest that can hold is now.
6. "References and responses": at most 16 `ref`. "Reactions": at most 8 by
   one person to one item. "Files": the limit in pixels. "Events" and
   "Offers": the limit of ten years.
7. Whether any of this needs a new value of `nntp2` is a question of
   [format-specification](format-specification.md), and holds for both.

`README.md`: "The reader", for what is not loaded and why; "Trust", for what
the skull does and does not say about a person; the commands, for the one
that fixes the user's own files.

Skills:

1. `content`: "Reading other people's content", a rule that the gate is the
   one place such a check goes, and that nothing behind it checks again.
2. `connections`: rule 1, that one connection's violation is still never an
   exception, and what is not read from a copy that has one.
3. `timestamps`: "Reading and comparing" rule 4 says a time is its author's
   claim. It stays so, with the limits.
4. `changing-the-format`: where a new header or a new `type` says which kind
   each of its fields is.
5. `commands` and `verbs`: where a verb runs the gate.

## Done when

1. A post with U+202E in its title, a `created` of tomorrow or 17 `ref`
   headers is refused by its verb, with the rule named.
2. A connection who publishes one such file shows with "☠", and nothing of
   theirs is in the feed. When they remove it and the user fetches, they are
   back.
3. `npm run check` passes.

## Open questions

The user decides 1 to 4.

1. **What "older than their profile" is measured against.** A profile has
   only `updated`, which is written anew whenever it is signed, so nearly
   every item would be older than it. Recommended: a new header in the
   profile for when it was first made, written once and never changed, with a
   rule that it never changes. A profile without one gets it at its next
   signing, set to the oldest `created` among its owner's items. The other
   ways: the oldest `updated` in the git history of the profile, which a copy
   from a static host does not have, or a fixed date, 2026-01-01.
2. **The votes and results of someone of whom nothing is loaded.**
   Recommended: they still count, in every count, as they do today from the
   proofs that others keep, and rule 1 is not applied to a vote or a result.
   Otherwise two people with the same files count differently, by their
   clocks and by whatever else the voter publishes, and a signed result stops
   matching. A time in the future gains a voter nothing: it can only make the
   vote late.
3. **How many plans.** Put off by the user. The parts that could stand
   alone: the specification of fields, names and tags in any script, the gate,
   and the skull.
4. **The questions of the characters research**, which belong to
   [format-specification](format-specification.md) and are listed there.
5. Whether the user's own profile and items are also checked against rule 1
   by their own clock before they are signed. A clock that is wrong would
   then refuse every post, and say why, which is better than a skull from
   everyone who reads it.
6. How many line breaks in a row, or lines in all, a text may have. Markdown
   draws several blank lines as one, so the limit may be needed only for a
   text shown unformatted, over `MAX_LENGTH` in `app/web/Markdown.ts`.
7. Whether rule 10 is a rule of the gate, which has to find links as
   `linksIn` in `src/links.ts` does and compare hosts, or a way of showing:
   the host a link leads to, after its words. As a rule it blocks an honest
   "example.com" that leads to "www.example.com" unless hosts are compared
   with care.
8. A single file that is read with no copy, by `lookFor` and `fetchItem` in
   `src/ghosts.ts`: it is not found, as any that fails. Whether its author is
   marked, when nothing else of theirs is at hand.
9. An image has no signature. Recommended: only an image that a file of its
   owner names, and that file verifies, can break rule 11.
10. `index.json` is not signed and is not judged here.
    [signed-index](signed-index.md) is about that.
11. Whether a message of someone who is blocked still makes them a person of
    the group, so that the group's people stay the same while its messages
    change.
