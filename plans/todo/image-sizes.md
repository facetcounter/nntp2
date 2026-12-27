# Image sizes

## Goal

The feed does not jump while its images arrive. The page keeps a space of the
right shape for each image in a post, a reply, an offer or an event, and the
image then fills it. Nobody has to do anything for it, and it works for what
is posted already.

Deferred on 2026-12-26 until after [version 1](version-1.md). The user does
not care that the page can jump for now. Both questions below are still open,
and nobody has decided on the recommendations.

## Open questions

### 1. Where the size is read

1. **From the file, when the feed is read, and kept in memory (recommended).**
   The server reads the first 128 KB of each image that the feed shows, once
   for each start of the app. It works for every image that is out there now.
   It costs one short read for each image at the first feed after a start.
2. **From the file, when an image is added or fetched, and kept on disk.** The
   first feed after a start reads nothing. It needs a cache file outside the
   content repositories, which has to be rebuilt when it is lost, and
   [feed-index](feed-index.md) has not settled where such a file lives.
3. **From a header that the author's tool writes.** Nothing is read from the
   file. Images that are posted already have no such header, so they still
   jump unless 1 is built too.

### 2. Whether the size goes in the format

1. **No (recommended).** Whoever has the item has the image too, or has
   nothing to show, and the name of the image is the hash of its bytes, so
   the file itself is the best source. No reader has to handle a claim that
   is wrong, and `docs/format.md` does not change.
2. **Yes, as a new optional header,** such as
   `size: <sha256>.jpg 1200x900`, which older readers ignore. It helps a
   reader that shows a post before it has the images, as
   [browser-reader](browser-reader.md) might. It is then in signed files for
   good, every edit has to carry it, and it is a claim. The page would use it
   only to keep the space, and the image itself decides once it is there. It
   cannot go in the `file` header: an older reader ignores a `file` value it
   does not know, and would show no image.

An optional header can still be added when a reader needs it. One that is out
cannot be taken back. The rest of this plan is written for the first choice
of both questions.

## Design

"Files" in the [format](../../docs/format.md) says what an image is. Nothing in
the format changes.

### What the size is

1. It is the width and the height in pixels as the image is shown.
   `imageSize` in `src/image.ts` gives them before any rotation. A new
   `shownSize` beside it swaps the two for a JPEG whose rotation is 5 to 8,
   which `readRotation` reads from the Exif part before the frame header.
2. A PNG or a WebP with a rotation is taken as it is stored. A WebP has its
   rotation after the picture, so the first bytes do not hold it. Such an
   image is rare. Its space can have the wrong shape, and the page then moves
   once, as it does today.
3. `imageSize` has to work on the start of a file. It does for a JPEG, a PNG
   and a GIF. `webpSize` asks for the whole file, because it first cuts out
   what the RIFF header announces. Change it to read the first chunk header
   and only the bytes of it that hold the size.

### What the server does

1. A new `src/imagesizes.ts` has `sizesOf`, which takes the items to show and
   gives the size of each file they name. It reads from disk only, as a `GET`
   has to.
2. For a plain image it reads at most the first 131,072 bytes, through a new
   function beside `readFile` in `src/tree.ts` that never follows a symbolic
   link either. That is room for one full Exif part and a color profile
   before the frame header. A file whose size is not in there has no size.
3. It does not check the hash. That would read every image whole, up to
   5,000,000 bytes each, before the first feed shows. A size from a file
   that fails its check is harmless: `file get` still refuses the file, and
   the page shows the description.
4. For a sealed file, which [private-images](../ready/private-images.md)
   adds, it opens the file with the reader function that plan puts in
   `src/tree.ts` and takes the size from the opened bytes. The whole file has
   to be read and decrypted, which is 524,336 bytes for nearly all of them.
   Only the size is kept, in memory. It is never written to a file or a log.
5. It remembers the answer for the life of the process, under the item's key
   with its version and the file's name, also when there is no size. A file
   that is missing is not remembered, because a fetch can bring it.
6. It looks only at the latest version of an item by the user or a
   connection. A ghost's images are never shown. A photo is left out too: the
   page of photos shows every picture in a square and does not jump.
7. It reads the files a few at a time. One that cannot be read has no size,
   and nothing is thrown past it.
8. `threadsOf` in `src/verbs/feed.ts` awaits `sizesOf` before `buildThreads`,
   and hands it over in `FeedOptions`, as it does `texts`. `itemView` stays
   without any reading of its own.
9. `ItemView` gets `sizes`, an optional record from the name of a file to
   `{ width, height }`. It is absent when no size is known. `files` stays as
   it is. The JSON of the commands that print items has `sizes` too.

### What the page does

1. `Thread.tsx` gives `sizes` to `Markdown`. `Formatted` hands them down in a
   context, by the address that `imageUrl` gives for each file, and `Picture`
   looks up its own `src`. The components stay the same objects, so that no
   image is loaded again when the page draws again.
2. `Picture` sets two custom properties on the `img`, `--w` and `--h`, and the
   class `sized`. Without a size it sets neither, and the image shows as now.
3. One rule in `app/web/style.css` keeps the space:

   ```css
   .markdown img.sized {
     width: min(100%, var(--w) * 1px, 480px * var(--w) / var(--h));
     height: auto;
     aspect-ratio: auto var(--w) / var(--h);
     object-fit: contain;
   }
   ```

   The width is what `max-width` and `max-height` give an image today: never
   wider than the text, than 480 pixels of height allow, or than the image
   itself. The 480 is that of `.markdown img` above it, so write it once, as
   a custom property.
4. The `width` and `height` attributes alone are not enough. With
   `max-width: 100%` and `max-height: 480px`, a tall image would keep the
   full width and be squeezed.
5. When the size is wrong, the image decides: `auto` in `aspect-ratio` takes
   the shape of the image once it is there, and `object-fit` never stretches
   it. The page moves once.
6. The space is empty while the image loads. There is no frame, colour or
   motion in it.
7. An image that fails to load still turns into its description, and the
   space closes. The server gives no size for a file that is missing, so this
   is left for one that fails its check.

### Beside private-images

`private-images` is built in two parts: first the core and the format, then
the app. This plan needs the core, for sealed files. It does not need the app
part, and the two can be built side by side. Both change
`app/web/Markdown.ts`, where that part gives the address of a sealed file its
item. This plan looks a size up by whatever address `imageUrl` gives, so it
works with either.

## Steps

1. In `src/image.ts`, let `webpSize` work on the start of a file, and add
   `shownSize`.
2. In `src/tree.ts`, add the function that reads the start of one plain image.
3. Write `src/imagesizes.ts`, for plain images and for sealed ones.
4. Add `sizes` to `ItemView` in `src/views.ts` and to `FeedOptions` and
   `itemView` in `src/feed.ts`, and call `sizesOf` in `threadsOf`.
5. In `app/web/`, pass `sizes` through `Thread.tsx` and `Markdown.ts` to
   `Picture`, and add the rule to `style.css`.
6. Change the skills, as below.

## Tests

1. `shownSize` gives the size of each image in `test/images.ts` from its whole
   bytes. For a large JPEG, PNG, GIF and WebP it gives the same from the
   first 131,072 bytes.
2. A JPEG with rotation 6 has its width and height swapped, and one with
   rotation 3 does not.
3. An image cut off at any byte has a size or throws `ImageError`, as the test
   in `test/photos.test.ts` shows for `imageSize`.
4. The feed has the size of an image in a post, a reply, an offer and an
   event, of the user's own and of a connection's.
5. An item whose image is missing, is a symbolic link, or is not an image is
   in the feed without a size, and so is the rest of the feed. When the
   missing image arrives, the next feed has its size.
6. Brian, who is a reader of a private post, has the size of its image in his
   feed. Phil, who is not, has neither the post nor a size. A sealed file
   that does not open gives no size.
7. A second feed reads no image again.
8. In the page, an image with a size has the class and both properties, and
   one without has none of them.
9. No test here can measure a layout. Someone looks at it once in a browser,
   with the network slowed down, and the "Result" says what they saw: a wide
   image, a tall one, a small one and a rotated one, in a wide window and a
   narrow one.

## Docs and skills

1. [web-platform skill](../../.claude/skills/web-platform/SKILL.md): rule 1 of
   "Loading and speed" says how an image in a post gets its size, and item 2
   of "Not built yet" goes.
2. [app skill](../../.claude/skills/app/SKILL.md): where the size comes from,
   and that it is never written down for a private image.
3. The format and the README do not change.

## Done when

1. With the network slowed down in the browser, a feed with images opens and
   nothing under an image moves when it arrives. The same holds for an image
   in a private post, for someone who can read it.
2. `npm run check` passes.
