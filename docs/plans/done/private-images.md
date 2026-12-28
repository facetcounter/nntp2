# Private images

## Goal

A private post can have images, and only the people who can open the post can
see them. Each image is encrypted on the author's machine and kept in their
content repository beside the public ones. The app shows it in the post, as it
shows any image. Everyone else sees that an encrypted file is there, and
nothing of what it shows.

## Design

"Decided" in [blob-storage](../todo/blob-storage.md) is the design: each file
is encrypted with a random key of its own, that key and the file's name are
inside the sealed post, and the public item names neither. This plan builds
that for images kept in the content repository. A store such as S3, video and
audio stay in blob-storage.

"Private items" and "Files" in the [format](../../format.md) say what a
private item and an image are today. The format and the README are not changed
with this plan: they describe what is built, and the bytes below are not final
until `/crypto-review` has read them. The build changes them, as "Docs and
skills" lists.

### Why not a public image in a private post first

The user first asked for this as a stopgap. It is not taken.

1. The picture leaks. It would be a plain file in `files/` that anyone can
   open, and its time would point at the private post it came with.
2. It stays for good. The content repository keeps its history, so a later
   change to private images would not take the public one back.
3. It is most of the same work: the inner `file` header, the check for files
   that nothing uses, the page and the warnings all change either way. Only
   the encryption is left out, and `src/seal.ts` has nearly all of that.
4. The app would have to say "private" beside a picture that is not.

### The file

An encrypted file is a **sealed file**. It is at
`<public key>/files/<sha256>.sealed`.

1. The name is the SHA-256 of the file's bytes as they are stored, which are
   the encrypted ones. Anyone can check that the file is whole, as for an
   image, and nobody without the key learns what it is.
2. The extension is `sealed` for every kind of image. `jpg` or `png` would say
   something about what is inside.
3. The **file key** is 32 random bytes, new each time a tool encrypts a file.
   The same picture in two posts is two files with two keys, so nobody can
   see that they are the same picture.
4. The file is `commit`, 32 bytes, and then the encrypted bytes. The key for
   AES-256-GCM is HKDF-SHA-256 of the file key, with an empty salt and the info
   `nntp2 private file 1`. The nonce is 12 zero bytes, the tag is 16 bytes, and
   the additional data is `commit`. This is `aesKey` in `src/seal.ts`, with a
   label of its own.
5. What is encrypted is padded as `sealed` is in a private item, with a
   higher floor: a 4-byte length, big-endian, then the image, then zeros up to
   the next power of two, and at least 262,144 bytes. This is `pad` and
   `unpad` in `src/seal.ts`, with the floor given.
6. So a sealed file is a power of two from 262,144 to 8,388,608 bytes, plus
   48: 32 for `commit` and 16 for the tag. The image inside is at most
   5,000,000 bytes and is a JPEG, PNG, GIF or WebP, as "Files" says. Nothing
   states its kind: a reader takes it from the first bytes once the file is
   open.
7. The tool cleans the image with `cleanImage` before it encrypts it. A
   reader of the post should not get the place and the camera either.
8. `commit` is HKDF-SHA-256 of the file key, with an empty salt and the info
   `nntp2 private file commit 1`. It ties the file to one key. AES-GCM does
   not, so an author could make one file that opens to two pictures, and change
   the picture under a trust mark by putting the other key in the post. With
   `commit`, the name of a sealed file fixes the picture, as that of a public
   image does, and nothing that names one has to take in its key.
9. The user decided 8 on 2026-12-27. The `commit` of a private item is a plain
   SHA-256 beside keys made with HKDF. Here both values come from the file key
   by HKDF with two labels, which follows a published argument that the format
   names, and the bytes of a file stay for good.

### Two sizes

With the limit below at its default of 500,000 bytes, a sealed file is one of
two sizes, each plus the 48 bytes:

1. 524,288 bytes, for an image over 262,140 bytes. Nearly every picture is
   this one, because a picture over the limit is scaled to just under it.
2. 262,144 bytes, for anything smaller.

What it costs: a small image is stored as 262,144 bytes, in a repository that
keeps every file for good, and a scaled picture as 524,288. What shows: which
of the two sizes a file is, and nothing finer.

Someone who raises their limit gets 1,048,576 and so on by the same rule, and
so more sizes. The two sizes assume that the limit is left alone.

Not taken:

1. **A random pad.** On one sighting it hides the same as a fixed step of its
   size, and a file is seen once. A reader cannot check it either: a fixed
   step is a rule that anyone can hold a file to, and a random length is not.
2. **Finer steps.** They cost less storage, but they let someone who holds a
   picture rule most sealed files in or out as that picture.

### The limit for a private image

An image added to a private post is at most a limit that the user sets. The
default is 500,000 bytes. A larger one is scaled down to fit. Public images
and the photo feed stay exactly as they are, at the format's 5,000,000.

1. The limit is the user's own choice for this computer, so it is in git's
   settings for `me/`, as `nntp2.privateImageBytes`, beside `nntp2.publish`.
   The [structure skill](../../../.claude/skills/structure/SKILL.md) puts a
   choice there that the app and the commands both follow. It is never
   published. It is a whole number from 262,144 to 5,000,000, and anything
   else counts as the default. A limit under 262,144 would make no smaller
   file.
2. The user sets it under "Settings" in the app, or with
   `nntp2 repository set`, as they set when to publish.
3. It is a rule of the author's tool and not of the format. A reader takes a
   sealed image of up to 5,000,000 bytes from anyone.
4. The tool scales, in one place, for the app and the command alike:
   `postOwn` cleans each image of a private post first, and gives it to the
   scaler below only when the clean image is still over the limit. It then
   cleans and checks the result as it does any image. So an image that is over
   the limit only by its metadata is not scaled, and a moving GIF like that
   keeps its motion. An image over 5,000,000 bytes is cleaned and scaled too. The
   same file then gives the same bytes from the app and from
   `nntp2 post create`, and there is one thing to test.
5. The page does not scale for the limit. It sends the file as chosen, and
   nothing in it changes but the refusal that goes and a hint beside the
   images of a private post, which says that pictures over the limit are made
   smaller. A file over 5,000,000 bytes still shows "Make it smaller" first,
   as for a public post, because that is the most the server takes. Such a
   picture is compressed twice.
6. An image that is under the limit once it is clean is not scaled.
7. Scaling makes a still JPEG. A moving GIF that is still over the limit loses
   its motion, and a PNG over it loses its sharp edges and its clear parts.

### The scaler

`scaleImage(bytes, limit)` in a new `src/own/scale.ts` gives a JPEG of at
most `limit` bytes. `src/image.ts` stays without it: the page imports that
file, and the scaler is for Node only.

1. It turns the picture upright, as its rotation says, lays it on white, and
   writes a JPEG at quality 85 with no metadata.
2. It aims just under the limit: it looks for the largest scale whose JPEG
   fits, in at most eight tries, and stops at one that pads to the same size
   as an image of exactly the limit would. Scaled pictures then share one
   sealed size. At the smallest limits, 262,144 and a little more, almost no
   JPEG pads to that size and still fits. After the last try it then gives the
   best one that fits, which is sealed as 262,192 bytes and not 524,336. The
   same holds just over any other step of the padding. A picture that fits at
   its full size is not scaled, and can be sealed smaller too. It never makes a
   picture larger than it was.
3. It throws `ImageError` for a file it cannot read, and for one that does
   not fit at any scale.
4. It writes no pixels to disk. The library would put those of a WebP that
   takes over 100 MB in a temporary file, so `VIPS_DISC_THRESHOLD` is set far
   above any picture before the library is loaded, unless the user set it. The
   pixels then stay in memory.

Node cannot read the pixels of an image, so this needs a library, the first
one that nntp2 has for images. `cleanImage` needs none because it only cuts
parts out of a file. These were compared, as the npm registry had them on
2026-12-24:

| | sharp 0.35 | wasm-vips 0.0.20 | jSquash | jimp 2.3 |
|---|---|---|---|---|
| What it is | libvips as native code, built ahead for each system | libvips as WebAssembly | four codecs as WebAssembly, made for browsers | JavaScript only |
| Windows, macOS, Linux | all three, on x64 and arm64, with no install script | anywhere Node runs | anywhere, with the modules loaded by hand in Node | anywhere |
| Installed size | about 20 MB, for the one system | 12 MB | about 2 MB | 1 MB and over thirty packages of its own |
| Reads JPEG, PNG, GIF, WebP | all four | all four | no GIF | no WebP without one more package |
| Rotation and color profile | both | both | neither: we would write them | drops the color profile |
| Licence | Apache-2.0, with libvips under LGPL-3.0-or-later | MIT, with libvips under LGPL | Apache-2.0 | MIT |
| Trust | C code in the process that can read the key file, built by its maintainers | the same code, held inside WebAssembly, where a fault cannot reach a file | held inside WebAssembly | no native code, and the most packages |

All four licences go with nntp2's AGPL-3.0-or-later.

**Decided: sharp.** The user chose it on 2026-12-24. It is the only one that does everything needed with
nothing written around it, it is the most used and the most tested of the
four, and it installs on all three systems with `npm ci` and no compiler.
What it costs is trust: its codecs are C, and they run in the process that
holds the user's key, which can never be replaced. Three things limit that.
It reads only a file that the user chose to post, and only one over the
limit. The lock file fixes its version and the hash of each package. And
`cleanImage` still goes over what it writes.

wasm-vips is the one to switch to if keeping that code away from the key ever
matters more than how long a library has been used: a fault in a codec then
gives a wrong picture and nothing else. It is at version 0.0, and far fewer
people use it. `scaleImage` is the only place that knows the library, so the
switch touches one file.

What the table says of sharp is from the registry and from what is known of
it, and nothing was installed to write this plan. The build proves it:
`npm ci` and the tests of `scaleImage` pass on Windows, macOS and Linux, and
if they do not on one of them, the build stops and says so before anything
else is written.

The app does not update itself on Windows, as
[windows](windows.md) says, so a native file that Windows holds open
is not in the way of an update.

### How the post names it

1. The inner item of a private post names each sealed file in a `file` header:
   `file: <sha256>.sealed <file key>`, with the key as 64 lowercase hex
   characters. At most four, as for any item.
2. Its body shows one as any image: `![a cat](files/<sha256>.sealed)`. The
   description is sealed with the body.
3. The outer item has no `file` header, as now.
4. A later version of the same item can name the same file with the same key.
   The key still encrypts one thing. An edit then adds nothing to the
   repository for an image it keeps.
5. A private item uses only sealed files, and a public item only plain ones.
   `writeItem` refuses anything else. A reader ignores a `file` value of the
   other shape, and shows the description in place of that image. The format
   already says to ignore a `file` value it does not know.
6. Only a private post has images. A private reply, a reaction and a message
   have none, as now, and a photo stays public.

### What a reader does

1. Anyone can check a sealed file's name, its size and its hash, and
   `repository verify` checks no more. It cannot look inside.
2. A reader who opened the post fetches nothing more: the file came with the
   repository. It opens the file with the key from the header, and treats the
   file as missing when it does not decrypt, the length inside is wrong, the
   image is over the limit, or the first bytes are not one of the four kinds.
3. A missing sealed file never makes the post missing. The reader shows the
   description in its place and keeps the rest, as for any image.

### What still shows

Encryption hides what the picture is. Anyone can still see:

1. That the author has a sealed file, from its name in `files/` and in
   `index.json`.
2. When it was added, and which private item it came with. They are in the
   same commit and the same publish, so the number of images in that private
   post shows too.
3. Which of two sizes it is, as "Two sizes" says, or of a few more when the
   author raised their limit.
4. That an edit kept it or a removal took it out.

And as for the post: the file is public for good, also in the history after
it is removed. A reader's key that leaks opens the post, and with it the file
key and the file. A reader can copy the picture. Everyone who fetches the
repository gets the file, whether they can open it or not.

Nobody learns what kind of image it is, its exact size, its description, who
can open it, or whether two sealed files are the same picture.

This follows [signal](../todo/signal.md): accept it and say so.
`PRIVATE_WARNING` and the README say it in plain words.

### Whether a file is in use

Only a private post names a sealed file, so only someone who can open the
author's private posts can tell that it is in use. The author always can: they
are a reader of every private item they write.

1. Every place that decides whether a file of the user's is in use reads
   their tree with their encryption key. Today `removingFiles` and
   `removeOwnFile` in `src/own/items.ts` read it without.
2. A sealed file is in use when a private item of the user's that opens names
   it. `spareFiles` in `src/tree.ts` calls no sealed file spare while the tree
   was read without the key, or while any private item of the user's own does
   not open. That one could use any of them. This is the rule it has for an
   item that cannot be read.
3. A publish refuses a sealed file that nothing names, as it refuses a spare
   image, and offers to delete it. The words say "file", not "image": the
   tool does not know what an unused one holds. When a private item of the
   user's that does not open could use the file, the problem names each such
   item with the `nntp2 item remove` for it, because no other list shows them
   and nothing can be published until then. This stands in until the gate of
   [sanitizers](../todo/sanitizers.md) is built, which then replaces it: there,
   such an item is a problem of its own.
4. Removing a post, or one version of it, deletes only the files which what was
   removed named and which `spareFiles` gives after the removal. So a version
   or an item that cannot be read, in a newer format or private and not open for
   the user, keeps its files. This is for public images too. A file that is kept
   for that reason stays until the user can read everything again: then a
   publish says that nothing uses it, if nothing does. `SENT_NOTE` still says
   that copies remain.
5. Lists of what is not published call one "a private file", with nothing
   else. A commit that holds only private items and their sealed files counts
   as private in `publishState`.
6. No index, cache or file says which post a sealed file belongs to. That is
   worked out each time from the opened posts, in memory.

### How the app shows one

The file key stays on the server. The page already gets the opened text of a
private post, and it gets the opened image the same way.

1. `file get` takes the item as well as the author and the name, for a sealed
   file. The server reads that version, which opens it for the user, takes
   the key from its `file` header, reads and checks the sealed file, opens it
   and sends the image. An item that does not open, or does not name the
   file, is `NotFound`.
2. The page asks for `/api/file/get/<author>/<name>` with the item's content
   id and version added. `imageUrl` in `app/web/Markdown.ts` builds it for a
   name that the item's `files` has. The key is never in an address, a view or
   a log.
3. `sendFile` already says `no-store`, so the browser keeps no copy on disk.
   It takes the content type from the first bytes of the opened image.
4. The server never writes an opened image to a file. `nntp2 file get` with
   `--out` writes where the user says, which is the user's own copy.
5. Compose stops refusing images when the post is private. It shows the same
   pictures and descriptions, and the warning before signing says what shows.

### What an older reader does

No new value for `nntp2` and no changeset: nothing that was valid changes,
and an older reader misreads nothing.

1. It opens the post and shows its words. Reader rule 6 under "Private items"
   tells it to ignore the inner `file` header, and the name in the body is not
   one it knows, so it shows the description where the picture is.
2. It skips the sealed file's name in `index.json`, so from a static host it
   never fetches the file.
3. In a clone it has the file and does not use it. Its `repository verify`
   names the file as one the format does not have.

### Review

The user runs `/crypto-review` on this plan before the build starts, and on
the pull request before it merges. This is an exception to the rule in the
[plans skill](../../../.claude/skills/plans/SKILL.md) that no plan waits for a
review, and the user chose it. A sealed file is published for good in the
bytes it was written in, so a fault found later cannot be put right for the
files already out. The review should look at these first:

1. A nonce of zeros with a key that encrypts one file, and whether any path
   can encrypt twice with one file key.
2. The additional data is `commit` and says nothing of the post: the file is
   tied to the post only by its name in the sealed, signed item.
3. The same file and key in a later version, sealed to other readers.
4. Padding to a power of two from 262,144, and what the two sizes still say.
5. That the key reaches no address, view, log, error or file.
6. That a file opens with one key only. The review of 2026-12-27 made a file
   that opened as two real pictures, when it did not begin with `commit` yet. A
   first answer was to put the key in the text hash of a trust mark, but
   everything else that names a file by its hash, such as the text of a private
   motion, would have had to take in the key too. The user decided on the same
   day that the file commits to its key, and that the key comes out of the text
   hash again.

The stub private-offers, which is being added on another branch, would come
after this plan: an offer has a picture.

## Steps

The plan is built in two stages, each on its own branch and in its own pull
request:

1. Stage 1a, on `private-images`: steps 1 to 10 and 12, and item 1 of "Docs and
   skills", which is the format. It is the code under the app and the commands.
2. A later stage: step 11, and items 2 to 7 of "Docs and skills". Until it is
   built, the page still refuses images in a private post, and shows the
   description where another tool or the command put one.

The plan stays in `ready/` until both are merged, and its "Result" is written
then.

1. In `src/seal.ts`, add `sealFile(image)`, which makes the file key itself,
   pads with the floor of 262,144 and returns the key with the sealed bytes, and `openFile(key, bytes)`, which
   returns the image or undefined. Nothing can give `sealFile` a key. Nothing
   that `seal` and `open` write or accept changes.
2. In `src/image.ts`, add the pattern for a sealed file's name beside
   `FILE_NAME`, the check of its size and hash, and `sealImage`, which cleans
   and then seals. Keep the kind check for the opened bytes.
3. In `src/item.ts`, let a private `NewItem` name sealed files with their
   keys, write them as inner `file` headers, and read them back into the
   `Item`: the names in `files`, the keys apart from them. Refuse a sealed
   name in a public item and a plain one in a private item.
4. In `src/tree.ts`, accept sealed names in `files/`, check one by size and
   hash in `readFile` for `checkFiles`, add a reader that opens one with the
   key from a given item, and change `spareFiles` as above.
5. In `src/indexfile.ts`, `src/staticcopy.ts` and `publishedTree` in
   `src/own/publish.ts`, take sealed names wherever image names are taken.
6. In `src/own/items.ts`, let `postOwn` seal the images of a private post, keep
   the sealed files and keys of earlier versions in `editOwnItem`, and read
   the tree with the encryption key in `removingFiles` and `removeOwnFile`.
   Let `removingFiles` delete only what `spareFiles` gives after the removal,
   among the files that the removed versions named.
7. In `src/own/publish.ts`, word the problem for a sealed file that nothing
   names, and count its commit as private.
8. In `src/verbs/file.ts` and `app/api.ts`, take the item for a sealed file
   and send the opened image. Add `--item` to `nntp2 file get`, and
   `--image` to the private form of `nntp2 post create`.
9. Read and write `nntp2.privateImageBytes` beside `nntp2.publish` in
   `src/own/choice.ts`, and add it to `repository set` and to what the page
   is told.
10. Add sharp to `package.json`, and see `npm ci` and one scaled picture
    work on Windows, macOS and Linux before the rest. Write `scaleImage` in
    `src/own/scale.ts`, and call it in `postOwn` for each image of a private
    post that is over the limit once it is clean. Check the cleaned result
    against the limit.
11. In `app/web/`, build the address in `Markdown.ts`, take the refusal out
    of `Compose.tsx` and `useCompose`, add the hint, and add the limit to
    `Preferences.tsx`. `chosenImage.ts` does not change.
12. Add the image to `PRIVATE_WARNING` in `src/privacy.ts`.
13. Change the format, the README and the skills, as below.

## Tests

1. A sealed file opens with its key and gives the same image. It does not
   open with another key, with one byte changed, or cut short. A file made to
   decrypt with two keys opens with one of them only.
2. `sealFile` twice on one image gives two keys and two different files.
3. A sealed file and its key, made once and committed with the tests, still
   open. It has to open in every later version. So does a signed private post
   with a picture, in `test/formats/1/`.
4. A private post with an image writes a `.sealed` file and no other file in
   `files/`. The outer item has no `file` header, and nothing in the
   repository, the index or the commit message holds the key, the
   description or the image's bytes.
5. Brian, who is a reader, gets the picture from `file get`. Phil, who is
   not, gets `NotFound`, and so does a request that names another item.
6. A sealed file that is missing, has another hash, fails to decrypt, or
   holds something that is not an image leaves the post showing with the
   description.
7. An edit keeps the file and adds none. Removing the post removes the file,
   and removing one of two versions that name it does not. Nor does it when
   the other version is in a newer format, or is private and does not open.
8. A publish refuses a sealed file that no private post names, and does not
   call any sealed file spare while a private item of the user's does not
   open.
9. `writeItem` refuses a public item that names a sealed file, and a private
   one that names a plain file. A reader ignores both.
10. The index lists the sealed file, and a copy from a static host fetches it
    and checks its hash.
11. In the page, a private post can have images, and the picture is asked for
    with its item.
12. A sealed image of 262,140 bytes is 262,192 bytes, one of 262,141 is
    524,336, and one of 10 bytes is 262,192.
13. With no setting the limit is 500,000. A setting that is not a number, or
    is under 262,144 or over 5,000,000, counts as 500,000.
14. `scaleImage` gives a JPEG that fits the limit and pads to the size that
    the limit itself would, for a JPEG, a PNG, a GIF and a WebP that are over
    it, and at a limit of 500,000 and of 2,000,000. A picture that its
    rotation turns comes out upright. A file that is not an image throws
    `ImageError`.
15. A private post with an image over the limit stores a sealed file of
    524,336 bytes, the same from `post create` and from the API. One under
    the limit is sealed as it was, and so is one that is over it only by its
    metadata: a moving GIF like that still moves. A public post and a photo store the same
    file untouched.
16. The tests of `scaleImage` pass on Windows, macOS and Linux. Where the
    tests do not run on one of them today, someone runs them there once and
    the "Result" says who and on what.

## Docs and skills

1. [format](../../format.md): a "Sealed files" part under "Files";
   the inner `file` header and reader rule 6 under "Private items", and what
   anyone can still see there; rules 3 and 6 of "The index"; rule 7 of "What
   a reader must tolerate".
2. [README](../../../README.md): "Private posts" loses "It cannot have images
   yet" and gains what shows; the lines under photos and offers that say a
   private item cannot have an image; the commands `post create`,
   `file get` and `repository set`; the limit and the two sizes, in plain
   words; the image library and its licences, under "Licence".
3. [content skill](../../../.claude/skills/content/SKILL.md): rule 7 of "What
   content is", rule 3 of "Signed", rule 5 of "Private".
4. [keys-and-encryption skill](../../../.claude/skills/keys-and-encryption/SKILL.md):
   the file key under "Encryption", and what an onlooker sees of a file under
   "Never tell a user that encryption does more than this".
5. [commands](../../../.claude/skills/commands/SKILL.md) and
   [app](../../../.claude/skills/app/SKILL.md) skills, where they speak of
   images.
6. [structure skill](../../../.claude/skills/structure/SKILL.md): rule 10 of
   "What goes where" says that `nntp2.publish` is the only such choice.
7. [blob-storage](../todo/blob-storage.md): say that images of a private post
   in the content repository are built.

## Done when

1. `nntp2 post create --to brianKantor -m "Look" --image cat.jpg --alt "a cat"`
   as facetcounter-test writes a private post, and Brian sees the picture in
   it in the app. Phil, who follows facetcounter-test and is not a reader,
   sees no post and cannot open the file.
2. A picture of several megabytes, added to a private post in the app or
   with the command, is stored as a file of 524,336 bytes, and the two files
   hold the same image.
3. `/crypto-review` has been run on the pull request and what it found is
   fixed or written in `docs/issues/`.
4. sharp has installed with `npm ci`, and scaled a picture, on Windows, on
   macOS and on Linux.
5. `npm run check` passes.

## Result

Built in the two stages that "Steps" gives: stage 1a, merged as #202, and stage
1b, on `private-images-app`. There is no new value for `nntp2`.

| Part | Files |
|------|-------|
| Sealing | `src/seal.ts`, `src/image.ts` |
| Reading | `src/item.ts`, `src/tree.ts`, `src/indexfile.ts`, `src/staticcopy.ts`, `src/verbs/file.ts`, `app/api.ts` |
| Writing and scaling | `src/own/items.ts`, `src/own/scale.ts`, `src/verbs/post.ts` |
| The limit | `src/own/choice.ts`, `src/verbs/repository.ts`, `src/cli.ts`, `app/web/PrivateImageSize.tsx` |
| Publishing | `src/own/publish.ts`, `src/privacy.ts`, `app/web/Publish.tsx` |
| The page | `app/web/Markdown.ts`, `app/web/Thread.tsx`, `app/web/Compose.tsx`, `app/web/useCompose.ts`, `app/web/Preferences.tsx` |
| Tests | `test/sealedfile.test.ts`, `test/scale.test.ts`, `test/formats/1/`, cases in `test/privateposts.test.ts` and `test/verbs.test.ts`, the tests beside the files of the page, and scenario 49 of the walkthrough |

What differs from the plan, or that it left open:

1. The address of an image in a private post has the item in the path, as
   `/api/file/get/<author>/<name>/<contentid>/<version>`, like the rest of the
   input of `file get`.
2. "Settings" offers five sizes, from 262,144 bytes to 5,000,000, and the one
   that is set now when it is another. The command takes any whole number
   between them. A list needs no "Save" and cannot hold a wrong number.
3. A new limit is not followed by a publish in the app, also with "at once"
   chosen, because it changes nothing that the user wrote.
4. The question before an unused private file is removed says that a copy of it
   cannot be opened, in place of advising to copy it: only the post had its key.
5. What is said about images is a constant of its own, `PRIVATE_IMAGES_NOTE`, and
   not in `PRIVATE_WARNING`. It shows where a private post is written and before a
   publish, and not before a message, the title of a group or a vote, which have
   no images.
6. The tests of `scaleImage` ran on Windows, macOS and Linux in run 52165053749
   of the Check workflow, on commit b804bde of `private-images`. They passed on
   all three. The run failed on Windows for other tests, which
   [windows-test-failures](../../issues/open/windows-test-failures.md) lists.
7. Scenario 49 was written and not run with this stage.

The plan [sanitizers](../todo/sanitizers.md) has what is left for later: a
"Remove" for a private item that does not open.
