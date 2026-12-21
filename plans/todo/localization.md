# Localization

Let the app be shown in other languages. Today every piece of text is
English, written in the markup, and several are built from parts, such as
the plural in `summary` in `app/web/Publish.tsx`.

## Open questions

1. Which library, or none: the text could be one object for each language
   with `Intl.PluralRules`.
2. Errors and warnings come from the server as English sentences, made in
   `src/`. Translating them means the API sends a code and values, which
   changes every route and the command-line tool's output.
3. How the language is chosen: from the browser, or by the user, and where
   that is kept.
4. Which languages come first, and who translates.
5. Right-to-left languages change the layout too.
6. The words of the emoji picker, such as "Search", and the names it searches
   are its own and in English. Which languages does it come with, and how is
   it given another?
