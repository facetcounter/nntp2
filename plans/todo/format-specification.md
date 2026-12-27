# A specification of what each field of the format may hold

`docs/format.md` says what headers a file has, and says little about what
may be in them: a header's value is any UTF-8 with no line break, and a body
is any bytes. This work writes down each kind of field the format has now,
such as a fixed word, a time, an address, one line of text, a text in
Markdown and the sealed bytes of a private item, and for each kind what it
may hold. [sanitizers](sanitizers.md) checks files against it.

## Decided

The user said these on 2026-12-26.

1. It is "not a lock on the format but a description of the current format
   types and their restrictions". A field that is added later names its kind.
2. It is what is checked in four places: a box in the app while it is edited,
   a command, the validation of a file, and what a fetch brings.
3. Everything that a person writes takes any language. A title is not ASCII.
   Tags, handles and aliases take any script too.
4. The names of headers and fields in a file are fixed words, and are never
   in another language. [field-words](field-words.md) says how a person is
   shown them.

## Open questions

1. Where it is written: as a section of `docs/format.md`, which every reader
   then has to keep, or as a document of its own beside it, and whether a
   reader that does not keep it still follows the format. A mark on a person
   whose file breaks a rule means little if another reader does not apply the
   rule.
2. Whether narrowing what a field may hold needs a new value of `nntp2`. No
   file is written differently, and a file that was valid can stop being so,
   which rule 3 of the `changing-the-format` skill does not allow.
3. The kinds themselves, and which kind each header, each field of a
   `connection`, `member` and `voter` line and each body is.
4. The exact characters that a line of text and a text may hold. The research
   is in `runs/ui-review/sanitizers-characters.md` in the development
   context. It gives lists of code points, so that two readers on different
   versions of Unicode agree, and ends with 17 questions, each with a
   recommendation. Four of them cost honest writers something:
   1. U+200B, the zero width space, is refused, though Khmer, Burmese and Lao
      text often holds it. Recommended: refused.
   2. The direction marks U+200E, U+200F and U+061C are allowed only on a
      line with a right-to-left letter. Recommended: so.
   3. A tag and a name hold no joiner, so a Persian tag cannot hold U+200C.
      Recommended: so, for now.
   4. A tag and a name are in one script, as a rule of the format.
      Recommended: so.
5. How a tag and a name in any script are written so that the same word is
   the same bytes, and how a name that looks like another is found.
6. That a handle in another script makes a profile invalid for a reader of
   today, so its owner is missing there with no advice to update. The user
   chose to widen `handle` itself, with no second header.
7. Whether it can be given in a form that a program reads, so that the checks
   and the document cannot drift apart.
