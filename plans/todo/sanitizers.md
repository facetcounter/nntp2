# Sanitizers, and a mark for a connection whose feed sets them off

Some of what a file can hold makes no sense, shows a reader something other
than what was written, or is an attack. Today each is caught where someone
thought of it, or not at all. This work lists them, gives each a sanitizer
that every verb and every fetch runs, and puts a skull and crossbones beside a
connection whose feed starts to hold them.

## Decided

The user said these on 2026-12-26, about [group-titles](../done/group-titles.md).

1. There is one list of these things, and a sanitizer for each.
2. Characters that show nothing, that turn the direction of text around, and
   line separators such as U+2028 are on the list. They are refused "in every
   single verb and incoming fetches": in what the user writes with any verb,
   and in what a fetch brings from anyone.
3. A time far in the future or far in the past on an item is on the list. It
   covers `created` on a change of a group's title, which the latest one wins:
   until this is built, `group-titles` assumes that nobody writes a later time
   to keep a title in place.
4. A connection whose feed starts to hold such things gets a skull and
   crossbones, "☠", beside their name.

## Open questions

1. What else is on the list. To look at: control characters in a header or a
   body, characters that look like others in a handle, a handle that copies a
   connection's, text or a file that is far too long, Markdown that hides
   where a link goes, an address that is not what it shows, and a file whose
   type is not what it says.
2. What a sanitizer does with what it finds, for each thing: refuse the whole
   item as missing, take the characters out, or show it with a warning. Taking
   out changes what was signed, so it can only be done for showing.
3. Whether this is a rule of the format, which every reader keeps, or of this
   tool alone. A rule of the format that refuses what was valid until now
   needs the care that the `changing-the-format` skill asks for.
4. What a verb says when it refuses what the user typed or pasted, and whether
   it offers the text with those characters taken out.
5. How far is "far" for a time, and which clock it is measured by. The
   `timestamps` skill says a time is its author's claim and a clock can be
   wrong.
6. When the mark appears and when it goes: at the first such item, at a share
   of their feed, and whether it stays once they stop.
7. What a press on the mark shows, and whether it is in the list of
   connections only or beside each item of theirs too.
8. What happens to what was fetched and published before this, and to the
   user's own items that would now be refused.
9. Whether it also holds for a ghost and for someone in a group whom you do
   not follow, whose files are fetched too.
