# Render Markdown

The feed shows `text/markdown` bodies as plain text with their line breaks.
Render them as Markdown instead, without letting other people's content put
HTML or scripts into the page.

## Open questions

1. Which subset of Markdown: links, emphasis, code, lists, images?
2. A dependency, or a small renderer of our own that outputs React nodes
   and never HTML?
3. Do links to other content, `<public key>/<contentid>`, become links in
   the reader?
