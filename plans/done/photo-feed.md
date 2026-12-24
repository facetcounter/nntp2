# Photo feed

## Goal

A user can post one square photo with a short caption and tags, and their
connections see these in a tab of their own, as a feed of pictures. The only
answer to a photo is a heart. Before posting, the user drags the picture to
fit a square and may give it one of six old-fashioned looks. It is a simpler
place than the threaded feed, for someone who wants to share pictures and not
to start a discussion.

## Design

"Photos" in the [README](../../README.md#photos) says what a photo is to the
user, and "Photos" in the [format](../../docs/format.md#photos) has the
`feed` header and the rules for writers and readers. This plan has what our
own tool and app do.

A caption carries tags: `tagsIn` in `src/tags.ts` finds them, and `writeItem`
writes the `tag` headers.

### What was decided

1. A photo is one picture, a short caption and tags. It has no title.
2. The only answer is a heart. There are no comments.
3. Photos show only in the "Photos" tab, and not among the posts.
4. The picture is cut square. The user sees what falls outside the square
   and drags the picture to fit.
5. Six looks can be put on the picture in place, before posting.
6. The picture is made no larger than a screen needs.
7. The tab is flat brown and beige with a small rainbow ribbon, and
   everything in it is square.
8. A description of the picture is not required.
9. A tag filters the photos. Their order is always by time, latest first.

### What a photo is

1. An ordinary post with `feed: photos`, as the format says, so nothing needs
   a new `nntp2` version or a changeset. An app that has not updated shows it
   as a post with a picture.
2. The caption is at most 280 characters, and may be empty. Its tags are
   found by `tagsIn`, and are `tag` headers as on any post.
3. A description of the picture is optional. It is the text in the brackets
   of the image in the body, and the brackets are empty without one. The app
   then calls the picture "Photo by brian" to a screen reader, so that it is
   still something.
4. A photo is always public. A private item cannot have an image.
5. A heart is the reaction ❤️ that exists already, added and taken back by
   the verbs that exist.

### Choosing the picture

`app/web/PhotoFrame.tsx` and `usePhotoFrame.ts`.

1. "Choose a photo" takes a JPEG, PNG, GIF or WebP file. Of a GIF that
   moves, only the first picture is kept, and the page says so.
2. The picture shows in a frame with a square in its middle. To start, its
   short side fills the square and it is centred. What is outside the square
   shows dimmed, so the user sees what will be lost.
3. Dragging moves the picture under the square, with a mouse, a finger or a
   pen, through pointer events. The picture cannot be moved so far that the
   square shows an empty part.
4. A slider, "Zoom", goes from the starting size to three times it.
5. With the frame focused, the arrow keys move the picture, and the slider
   works with the keyboard as any does. The frame is called "Position the
   photo", and says where the arrow keys are.
6. The position and the zoom are plain numbers in the hook: the centre of
   the square in the picture, from 0 to 1 each way, and the zoom. The
   functions that keep them in bounds, and that turn them into the rectangle
   of the picture to keep, are plain ones in `app/web/photoCrop.ts`.

### The looks

`app/web/photoEffects.ts`. Each is a plain function from the pixels to the
pixels, with no canvas filter, so every browser gives the same picture and
each can be tested on a few pixels.

| Name | What it does |
|---|---|
| None | Nothing. It is chosen to start with. |
| Faded | Less contrast, lifted blacks, a little less colour. |
| Sepia | Brown tones in place of the colours. |
| Mono | Black and white, with more contrast. |
| Warm | More red and yellow, and dark corners. |
| Cool | More blue, and less colour in the shadows. |
| Crossed | Green shadows and yellow lights, as film developed in the wrong bath. |

1. Under the frame is a row of small squares, one for each look, each
   showing this picture with it, and its name under it. They are radio
   buttons in a group called "Look".
2. Choosing one shows it on the picture in the frame at once. Nothing is
   saved until the user posts.
3. The names are ours. Do not use the name of a filter from any product.

### What is saved

1. On "Post", the chosen square is drawn on a canvas at its own size or at
   1080 pixels on a side, whichever is smaller, the look is put on the
   pixels, and the canvas gives a JPEG at quality 0.85. A picture is never
   made larger.
2. That file goes to the server as an image of a post does now, and
   `cleanImage` still runs on it. The canvas has already left out what the
   camera wrote.
3. The original file never leaves the page, and is not in `me/`.

### The verb and the feed

Follow the [verbs skill](../../.claude/skills/verbs/SKILL.md) for the names.

1. `photo create --image <file> [--alt <description>] [-m <caption>]` writes a
   photo. It refuses an image that is not square or is over 1080 pixels on a
   side, and a caption over 280 characters or of more than one paragraph.
   The command line does not cut or change a picture:
   it takes one that is ready.
2. `Feed` gets `photos`: each with its item, the name of its file, its
   description, caption and tags, and its hearts as a `ReactionView`. They
   are latest first, by the `created` of each photo's first version as its
   author claims it, always. A heart does not move a photo up, as an answer
   moves a thread up among the posts.
3. The threads of `Feed` no longer have photos. A reply to a photo and any
   reaction but ❤️ are in neither list.
4. `feed show --photos [--tag <tag>]` lists the photos: who, when, the
   caption and how many hearts.
5. A photo of yours has "Remove" under it, which is `item remove`. It has no
   "Edit": to change one, remove it and post again.

### The tab

1. "Photos" is the fourth tab, after "Messages", at `#/photos`.
2. At its top is the box to post one: "Choose a photo", then the frame, the
   looks, "Describe the photo (optional)", "Caption" with its count of
   characters left, and "Post".
3. Under it the photos are in one column, each a card no wider than 480
   pixels: the author's name and the time, the square picture, a heart with
   its count, the caption, and "Remove" on your own.
4. The heart is a button, "❤️ 3, Brian and Phil", pressed when yours is
   among them, as a reaction is in a thread. With none it is "Heart", and
   shows an empty heart.
5. A tag in a caption is a link to `#/photos/<tag>`: the same tab, with only
   the photos that have the tag. Over them it says "Photos tagged #bread",
   with "Show all" beside it. The order does not change: latest first. The
   page of a tag among the posts is left as the tags plan has it.
6. Choosing a connection at the side shows only their photos. With a tag
   too, a photo has to pass both.

### The look of the tab

1. The tab has colours of its own, the same in every theme: flat beige for
   the page and the cards, dark brown for the text, brown for buttons and
   links. No gradients, no shadows, and square corners on everything in it.
2. They are the custom properties that the rest of the page uses, `--bg`,
   `--card`, `--ink`, `--muted`, `--accent`, `--on-accent`, `--line` and
   `--field`, given other values on the element of the tab. Nothing in the
   tab then needs a rule of its own for colour. Start from these, and change
   a shade when the contrast test asks:

   | Property | Value |
   |---|---|
   | `--bg` | `#e8dcc6` |
   | `--card` | `#f4ecdc` |
   | `--ink` | `#3a2a1e` |
   | `--muted` | `#6a5444` |
   | `--accent` | `#6f472d` |
   | `--on-accent` | `#f4ecdc` |
   | `--line` | `#cbb994` |
   | `--field` | `#86694f` |

3. The ribbon is four flat bands, red, yellow, green and blue, each 4 pixels
   wide, running down the left of the heading "Photos" and of each card's
   top edge. It is decoration: it carries no meaning and has no text on it.
4. It is reminiscent of the instant cameras and photo apps of about 2011,
   and copies none of them. Draw no camera, and use no logo, name or icon of
   any product.
5. The contrast test measures these colours as it measures a theme.

### Left out

1. Comments, and any reaction but a heart.
2. Private photos, which wait for images in private items.
3. Albums: [photo-albums](../todo/photo-albums.md).
4. Width and height in the format, as [image-sizes](../todo/image-sizes.md)
   asks. Every photo is square, so this feed does not jump.
5. Editing a caption.

## Steps

1. `src/item.ts`, `src/own/items.ts`: `feed` on an `Item`, and writing a
   photo with its checks. The size of the picture is read from the file's
   first bytes, in `src/image.ts`.
2. `src/verbs/`, `src/cli.ts`, `app/api.ts`: `photo create` and its route.
3. `src/feed.ts`, `src/views.ts`: `photos` in the feed and out of the
   threads, and `feed show --photos`.
4. `app/web/photoCrop.ts` and `photoEffects.ts`, with their tests.
5. `usePhotoFrame.ts` and `PhotoFrame.tsx`: the frame, the drag, the zoom
   and the keys.
6. `usePostPhoto.ts` and `PostPhoto.tsx`: the looks, the description, the
   caption and "Post", which makes the JPEG.
7. `Photos.tsx`: the tab and its cards, the heart and "Remove".
8. `usePage.ts`, `App.tsx`: the tab, and the tab with a tag.
9. `style.css`: the colours of the tab, the ribbon, the frame.
   `src/contrast.ts`: the tab's colours.
10. A scenario in `docs/walkthrough.md` and in the script: Phil posts a
    photo with a look and `#bread`, Brian gives it a heart, and
    facetcounter-test sees both and presses the tag to see only it.

## Tests

1. `readItem` and the feed: a photo is in `photos` and in no thread. With
   two files, a title, a `ref` or no image at the start of its body, it is
   an ordinary post in the threads. `feed: other` is an ordinary post.
2. `photo create`: each refusal, with exit 2, and that nothing is written.
3. A reply to a photo and a 👍 on one are in neither list. A ❤️ counts, once
   for each person, and is marked when it is yours. A heart on an older
   photo leaves it under a newer one.
4. A caption of 300 characters from another tool shows cut at 280, and
   Markdown in a caption shows as its characters.
5. `photoCrop`: a wide, a tall and a square picture start centred and
   filled. A move past each edge stops at it. At three times the zoom the
   rectangle is a third as wide. The size saved is never over 1080 and
   never over the rectangle's own.
6. `photoEffects`: each look on black, white, mid grey and one colour gives
   the pixels written in the test, keeps the alpha, and "None" changes
   nothing.
7. The frame: the arrow keys and the slider move it, and it has its name.
   A drag is tested in the hook, with the numbers a pointer would give.
8. The tab: the cards, the heart's name in each state, pressing it, "Remove"
   only on your own, and the tab in the accessibility test. A tag filters,
   keeps the order, and "Show all" takes it off. A photo with no description
   is called "Photo by" its author.
9. The contrast test passes with the tab's colours in every pair it has.

## Docs and skills

1. README: "Photos" under "The idea" is written. Add the commands, and the
   tab to "The local app".
2. `docs/format.md`: "Photos" and the `feed` row of the header table are
   written.
3. `docs/walkthrough.md` and `docs/accessibility.md`: the scenario, and
   posting a photo with the keyboard alone.
4. The content skill, for a kind of content with limits the reader keeps.
   The front-end skill, for colours that belong to one tab and not to a
   theme. The app skill, for the new tab.

## Done when

1. Phil chooses a wide picture, drags it, picks "Sepia", writes "Proving
   overnight #bread" and posts. The file in `me/` is a square JPEG of at
   most 1080 pixels.
2. Brian fetches, sees it in "Photos" and not in "Posts", and gives it a
   heart. Phil fetches and sees "❤️ 1, brian".
3. `npm run check` passes.

## Result

Built as planned, with these differences.

1. The rules of a photo are in a file of their own, `src/photos.ts`, and not
   in `src/item.ts`: the writer, the reader, the verb and the page all use
   them, and the page cannot load what `src/item.ts` imports for signing.
2. `ownFeed` and `takeApart` in `src/feed.ts` are the one place that says
   which list an item is in. [offers](../ready/offers.md) and
   [events](../ready/events.md) add a case there.
3. `feed show --photos` is an option of the command alone. The verb gives the
   threads and the photos in one feed, so the route needs no second form.
4. Everything that needs a canvas is in `app/web/photoDraw.ts`, which the plan
   did not name. The frame is one canvas that draws the square and the dimmed
   rest, so no colour of the style sheet is needed to dim, and a look is put on
   the pixels of the square there too.
5. The page gives every colour that a theme sets, and not only the eight of
   the table: `--raised`, `--public`, `--ghost`, `--warn` and `--err` have
   values of its own too, or the theme's would show on beige. The eight are as
   the table has them, and all pass the contrast test.
6. With no heart the button shows "♡ Heart", and is called "Heart".
7. `item edit` refuses a photo, so that the command line has no "Edit" either.
8. A photo by someone the user does not read is not shown, as their posts are
   not.
9. Scenario 42 is in `docs/walkthrough.md` and `scripts/walkthrough.ts`. It
   was not run, because `npm run walkthrough` publishes to GitHub.

Files: `src/photos.ts`, `src/item.ts`, `src/image.ts`, `src/own/items.ts`,
`src/own/publish.ts`, `src/feed.ts`, `src/views.ts`, `src/verbs/photo.ts`,
`src/verbs/feed.ts`, `src/verbs/index.ts`, `src/cli.ts`, `app/api.ts`,
`app/types.ts`, and in `app/web/`: `photoCrop.ts`, `photoEffects.ts`,
`photoDraw.ts`, `usePhotoFrame.ts`, `PhotoFrame.tsx`, `usePostPhoto.ts`,
`PostPhoto.tsx`, `Photos.tsx`, `usePage.ts`, `App.tsx`, `api.ts`,
`queries.ts`, `style.css` and `testing.tsx`, with their tests.
