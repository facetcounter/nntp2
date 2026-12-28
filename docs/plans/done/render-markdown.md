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

## Result

Built on the branch `content-management`, in `app/web/Markdown.ts`, with
tests in `test/markdown.test.ts`. The open questions were answered so:

1. CommonMark and GitHub's additions: tables, task lists, strikethrough
   and bare links. A single line break is kept, as the feed did before. An
   image is shown as a link and not loaded. [Media](media.md) is the
   plan for images.
2. A dependency, `react-markdown`, with `remark-gfm` and `remark-breaks`. It
   outputs React elements and never HTML. A parser of our own would have
   been more code to get wrong on text from strangers.
3. Links to other content are shown as text. Nothing in the app can open one
   yet.
