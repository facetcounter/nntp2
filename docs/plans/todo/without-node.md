# Without Node

Let the verbs run where there is no Node and no `git` program: in a page on
a phone, and in a page that a static host serves. The front end reaches
everything through `app/web/api.ts`, so it does not change. That file gets a
second form that calls the verbs in the page, and the verbs get git, files
and paths handed to them. [browser-reader](browser-reader.md) is the
first piece: reading needs no key and little of git.

27 of the 77 files in `src/` import a Node module. Most take only
`node:path` and `node:fs/promises`. `src/git.ts` is the hard part: it
exports 69 functions, and 20 files use it. [without-git](without-git.md) is
about that part.

## Open questions

1. Whether a git library written in JavaScript can do what `src/git.ts`
   does, and gives the same bytes, so that what one signs the other
   verifies. Both would run against the same tests.
2. Where files and the key are kept on a phone, and what protects the key
   there: [key-in-the-browser](key-in-the-browser.md).
3. Publishing from a phone: a push over HTTPS with a token, or the host's
   own API.
4. One identity on two devices means the key in two places and two writers
   to one content repository. How the key gets to the second, and what
   happens when both wrote.
5. A web view in an app from a store, or a page that the phone installs
   from its browser. A native app would fork the front end, and is not
   wanted.
6. `node:sqlite` and `node:crypto`, in the five files that use them.
