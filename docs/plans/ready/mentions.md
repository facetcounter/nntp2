# Mentions

After: links-in-private-items

## Goal

An author names someone with `@` in a post, a reply, an offer, an event or a message.
Every reader sees the mention as a link, with their own name for that person, and a
search for `@philLapsley` finds what mentions Phil. When a fetch brings something that
mentions you, a "Mentions" tab shows until you have looked.

## Design

A mention works as a [tag](../done/tags.md) does: the author's tool writes a header
when it signs, and a reader uses only the header. The finder is the one that
[links-in-private-items](links-in-private-items.md) puts in every box.

### What was decided

The user decided these on 2027-01-01.

1. **A mention is a header with a public key**, and the name as the author wrote it.
   A name alone says nothing: names come from each reader's own connections, and two
   people can have the same one. `@philLapsley` in a text with no header for it is
   text, so nobody is mentioned by a name that looks like theirs.
2. **Each reader sees their own name for the person**, where the author's word stood.
   For a key the reader has no name for, the author's word shows.
3. **Everything with a Markdown body can have one**: a post, a reply, an offer, an
   event and a message. Not a photo's caption, which has no tag and no link either.
4. **The author mentions anyone whose key they have**: a connection, and a person of
   one of their groups.
5. **A mention shows as a tag does**, as a link. It opens the search for that person's
   mentions, and the search takes `@name` as it takes `#tag`.
6. **A temporary tab.** "Mentions" is after the other tabs, with the mark, while there
   is a mention of the user that a fetch brought and they have not looked at. One look
   is enough: once the page was open and the user leaves it, the tab is gone. The
   mentions stay, under a search for the user's own name.
7. **A mention in a chat raises the tab too**, whatever the size of the group, besides
   the mark on Messages.
8. **A mention by someone whose content you do not fetch never reaches you.** That is
   accepted: nothing is stored with the person who is mentioned, as the
   [content skill](../../../.claude/skills/content/SKILL.md) says, and so a stranger
   cannot raise a tab in your app.
9. **No new version of the format.** An older reader ignores the header and shows the
   text with the author's word.

### The format

A new part, "Mentions", after "Tags":

1. `mention: <public key> <name>`, 0 to 8 times, on an item whose type is
   `text/markdown` or `application/x-nntp2-message`. The key is 64 lowercase hex
   characters. The name follows the rules for a handle. Each key once, and each name
   once.
2. A tool writes one for each `@name` outside code and addresses that its user chose a
   person for. It writes `@name` in the body with the name of the header.
3. A reader ignores a `mention` that breaks these rules, and any past the eighth. It
   never makes the item invalid.
4. A reader shows each `@name` of a header as a mention of that key, with whatever name
   it has for the key. Any other `@word` is text.
5. In a private item the headers are sealed with the rest.
6. A mention is not a response and not a link to an item: it moves nothing, and nobody
   is fetched for it.

### What a mention tells

The README says these:

1. A mention in a public item publishes that its author knows that key, as a `ref` to
   someone's post does.
2. A mention in a private item or a message is sealed. Someone who is mentioned and
   cannot read it learns nothing, and the verb tells the author so in `notes`:
   "philLapsley cannot read this, and will not see that you mentioned them."
3. Anyone you fetch can mention you, and only they.

### In the code

1. `src/mentions.ts`: `writtenMentions` and `mentionsIn`, beside `writtenTags` and
   `tagsIn` in `src/tags.ts` and with the same scan, and the check of a header.
2. `src/item.ts` reads and writes the headers. `post create`, `reply create`,
   `offer create`, `event create`, `message create` and `item edit` take `mentions`,
   a list of name and key, from the app. Without it, as from the command line, an
   `@name` that is the name of exactly one person the user knows is a mention, and the
   verb says in `notes` which `@words` it took for none and why. An edit keeps the key
   of a name that had one.
3. `itemView` and `messageView` give `mentions`: the key, the author's word, the
   reader's name, and `you` for the user's own key.
4. `Markdown` gets them, and draws each as it draws a tag, with the author's word in
   its `title` when the reader's name differs.
5. The finder: `@` in a box opens it on people, as `[[` opens it on items. In a chat
   the people of the group come first.
6. `src/search.ts`: a term `@name`, for every key the user calls so, and `@` with the
   start of a key. A mention in a private item or a message is found as far as the
   user reads it, and `public` leaves those out.
7. The tab. A page `mentions` in `app/web/usePage.ts`. `markedPages` in
   `app/web/marks.ts` gives it while a mention of the user came after the page was
   last opened, as it does for the others, and `Tabs.tsx` has the tab only then and
   while the page is open. The page lists those mentions, newest first, each with who
   wrote it and its first words, and opens it where it lives: the thread, or the chat
   at the message.
8. `mention list` prints what mentions the user, and `--of <name>` someone else.

### Left out

1. A mention of someone whose key the author does not have.
2. A mention in a photo's caption.
3. A notice outside the app, and a count on the tab.
4. Telling someone of a mention by a person they do not fetch.

## Steps

1. The format and the README, with this plan.
2. `src/mentions.ts`, and the headers in `src/item.ts`.
3. The verbs that write, with the notes.
4. The views, and `Markdown`.
5. The finder on `@`.
6. The search.
7. The tab, its page and `mention list`.
8. Scenario 57 of the walkthrough: Brian mentions facetcounter-test in a post and in a
   chat, the tab shows after a fetch, and it is gone after one look.

## Tests

1. A post with `@philLapsley` chosen from the finder has one `mention` header with
   Phil's key. The same word typed with no person chosen, inside code, or as the name
   of two people has none, and the note says so.
2. A header with a bad key, a bad name, a repeat, and a ninth are each ignored, and the
   item is still read.
3. A reader who calls that key "phil" sees `@phil`. A reader with no name for it sees
   the author's word. A 1.0.1 reader shows the text: the header is one it does not
   know.
4. A mention in a private post and in a message is nowhere in the file. Someone who
   cannot read it is not told, and the author gets the note.
5. A search for `@philLapsley` finds the post, the reply and the message, and with
   `public` only the first two.
6. The tab is absent with nothing new, present after a fetch brings a mention of the
   user in a post and in a chat, and absent again once the page was opened and left.
   The user's own mention of themselves raises nothing.
7. An edit that takes the `@name` out takes the header out.
8. The finder on `@`, a mention in a text, the tab and its page go through axe.

## Docs and skills

1. `docs/format.md`, "Mentions".
2. README: a part "Mentions", "Search", "Messages" and the commands.
3. The [content skill](../../../.claude/skills/content/SKILL.md), rule 4, which names
   mentions, and the [app skill](../../../.claude/skills/app/SKILL.md) and the
   [ui skill](../../../.claude/skills/ui/SKILL.md) for the tab that comes and goes.
4. `docs/accessibility.md`, for a tab that appears without being asked for.
5. `docs/walkthrough.md`, scenario 57.

## Done when

Brian writes "@facetcounter-test look at this" in a chat. After a fetch,
facetcounter-test has a Mentions tab, opens it, follows the row to the message, and
the tab is gone. A search for `@facetcounter-test` still finds it. `npm run check`
passes.
