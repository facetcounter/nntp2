# A dictionary for the words of the format

The format has words of its own: the names of headers such as `title` and
`created`, the names of fields such as `location` and `alias`, and fixed
values such as `offers`, `maybe` and `pull`. A person meets them in labels, in
what a command prints and in every message that refuses something, always in
English. This work gives each of those words one entry in a dictionary, with
what to call it in each language, so that nothing shown to a person spells a
word of the format out by itself.

The user asked for it on 2026-12-26, while planning
[sanitizers](sanitizers.md): "header names and field names should be from a
dictionary of localized values."

## Decided

The user said this on 2026-12-26.

1. The words in a file stay as they are. A header name or a field name in a
   signed file is never in another language: the signature covers the bytes,
   and every reader has to find the same headers.
2. Wherever a person is shown one of those words, it comes from the
   dictionary, in their language.

## Open questions

1. Which words are in it: header names, the names of fields in `connection`,
   `member` and `voter` lines, the fixed values of `type`, `feed`, `offer`,
   `available`, `cancelled` and an answer, and the kinds of field that
   [sanitizers](sanitizers.md) defines, which its messages name.
2. Where the dictionary is, so that `src/`, the commands and `app/web/` all
   read the same one, and `docs/format.md` and the site can be checked
   against it.
3. Whether the names of a command's options, such as `--alias`, and the
   fields of `--json` and of the API come from it too. A script reads those,
   and one that works in one language must work in every other.
4. How this divides from [localization](localization.md), which is about the
   sentences of the app, and which of the two is built first. That stub's
   second question, that errors from `src/` are English sentences, meets this
   one: a message that names a field would take the field's name from here.
5. Who writes the entries of a language, and what shows for a word that a
   language has no entry for.
