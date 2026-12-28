# Web annotations

Anything a user can publish, a post, a reply, a reaction or a
[vote](../done/group-votes.md), can be attached to a place on a web page. A browser extension shows what your
connections attached to the page you are on, as comments beside the element
or the text they point at. It makes the whole web something to respond to,
with the same identities, signatures and connections as everything else.

## Open questions

1. How an item names its target: the page's address, and then a selector
   for an element, a quoted match of its text, or a position. The W3C Web
   Annotation selectors already cover these.
2. Whether the target is a new header or a new form of `ref`, so that
   replies and reactions attach with no change of their own.
3. When two addresses are the same page, and what an annotation of a page
   behind a login means.
4. Where the extension gets content: the local app's server, which today
   refuses any page but its own, or the
   [browser reader](browser-reader.md) over HTTP.
5. The extension must match annotations to pages on the user's own machine.
   Asking anyone which annotations a page has would tell them what the user
   reads.
6. What shows when the page changed and the target is gone. Missing content
   is normal here, so the annotation should stay, without its place.
7. Whether a user can write from the extension, or read what is private
   there: [key-in-the-browser](key-in-the-browser.md).
8. Whether the app lists annotations by page, for someone without the
   extension.
