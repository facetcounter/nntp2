# Cryptography review of pull request #202, private images, round 1

This record was made on 2026-12-28 from the report and the transcript of the
session. The record rule is newer than the review, so "Scope" was put together
afterwards: the files are those the session read, and which functions it read
in each was not kept. Paths in the report are as they were then: `plans/` and
`issues/` are now `docs/plans/` and `docs/issues/`.

## Scope

1. **What was reviewed:** `git diff origin/main...HEAD` at
   `b804bde20a2b91abc4e844f4adb7402602eb48bc`, which is the two commits
   `be47f18ab88e55d03dca03ce7d756576b52af557` and `b804bde`, of pull request
   #202. The hash of `origin/main` at that time was not kept.
2. **Files read:** most of `src/seal.ts`, `src/item.ts`, `src/trustmark.ts`,
   `src/image.ts`, `src/own/scale.ts`, `src/own/items.ts`, `src/ballot.ts`,
   `app/api.ts` and "Sealed files" and "Trust marks" in `docs/format.md`. In
   part: `src/private.ts`, `src/tree.ts`, `src/feed.ts`, `src/views.ts`,
   `src/privacy.ts`, `src/indexfile.ts`, `src/staticcopy.ts`, `src/cli.ts`,
   `src/votes.ts`, `src/motions.ts`, `src/keys.ts`, `src/signed.ts`, the
   files of `src/own/` and `src/verbs/` that touch a file, the pages in
   `app/web/` that show an image, and the tests `sealedfile`, `private`,
   `privateposts`, `trustmarks`, `items`, `verbs`, `scale`, `formats` and
   `server`.
3. **Left out:** `src/own/keyfile.ts`. `npm run check`, the app and the
   walkthrough. sharp's own codecs, and its temporary files on Windows and
   Linux. Whether a sealed file was already on a host.
4. **Full or quick:** full. All nine questions.
5. **Checks broken:** 31, one at a time, in copies, against `sealedfile`,
   `private`, `trustmarks`, `formats`, `signing` and `privateposts`. 26
   were noticed. "The breaks" in the report lists them.
6. **When and with what:** 2026-12-27, `claude-opus-5-6`, no limit on time.

## Findings and their state

Five findings: one medium, four low. All five were fixed in #202 before it
merged, and [round 2](2026-12-27-private-images-202-round-2.md) checked each.

| Finding | Level | State |
|---------|-------|-------|
| 1, a sealed file does not commit to its key | Medium | Fixed in #202 |
| 2, "the first four" counted two ways | Low | Fixed in #202 |
| 3, scaling a large WebP writes a temporary file | Low | Fixed in #202 on macOS. Linux and Windows not checked |
| 4, four breaks that no test notices | Low | Fixed in #202 |
| 5, no private post with a picture in `test/formats/` | Low | Fixed in #202 |

## The report as written

Reviewed: the two commits be47f18 and b804bde, as `git diff origin/main...HEAD`
at b804bde. This is a full review. Nothing in the worktree was changed.
Experiments and breaks ran in copies in the session's scratchpad.

### The answer first

**The fix that is built is enough for trust marks. It is not enough for a file
that is published for good. The sealed file should also commit to its key, and
that should go in before this merges.**

1. No High finding: every promise that the format makes today holds.
2. Finding 1 is the one that cannot be put right later. After the first
   sealed file is published, a commitment needs a second kind of file, and
   readers must accept the first kind for ever.
3. Findings 2 to 5 are Low, and can be fixed at any time. Finding 2 is best
   fixed now, because it is about what the format means.

### The threat model

From "The threat model" in private-posts-review, with what images add:

| Who | Has | Promised against them |
|---|---|---|
| Anyone | every repository and its history, for ever | They learn that a sealed file is there, when, with which private item, and its size to a power of two. Not what it shows |
| A reader | the content key and the file key | They cannot change what others see, or pass a picture off as the author's |
| A former reader | the keys of the versions they could open | Nothing about those versions. A picture that a later version keeps is one they already have |
| The author in bad faith | everything about their own file, and the choice of its keys | All readers of one version see one picture. A trust mark stops holding when what it marks changes |
| Another website in the reader's browser | requests to the local app | It does not learn whom the user reads |

The author in bad faith matters most here: only they can make a file with two
keys.

### Findings

#### 1. Medium. The name of a sealed file does not fix the picture, and every rule made from now on has to remember that

`src/seal.ts:280` (`sealFile`), `src/seal.ts:288` (`openFile`), "Sealed files" in
`docs/format.md`.

**What was shown.** I made one file that opens as two real pictures. The
earlier review got noise after the first bytes, and left this open.

1. It took 7 seconds on this laptop, most of it a search through 4.2 million
   keys.
2. `checkFile` accepts the file, at 262,160 bytes. `openImage` with key 1 gives
   a red JPEG of 300 by 200, and with key 2 a blue one of 200 by 200. sharp
   decodes both.
3. The method is published: Albertini and others, "How to Abuse and Fix
   Authenticated Encryption Without Key Commitment", USENIX Security 2022.
   RFC 9771 calls the missing property key commitment.

**Why the text hash is enough for a trust mark.**

1. The hash has the name and the key. The name fixes the stored bytes, by
   SHA-256. The key and the bytes fix the picture, because under one key a
   ciphertext opens to one text.
2. It takes them from `fileKeys`, which is also the only place that
   `readSealedFileOf` takes a key from. So what is hashed is what is shown.
3. No other text gives the same bytes to hash: a header holds no newline, and
   an empty line ends the headers.
4. Taking out the `file` lines, or only the key, fails a test.

**Where else the gap could matter.**

| Where | Covers the key? |
|---|---|
| Readers of one version | Yes. `commit` fixes the content key, so they all get the same `file` header |
| Acknowledgement | Yes. It hashes the whole file |
| Trust mark | Yes, with this change |
| Ballot hash of a private motion (`src/ballot.ts:316`) | **No.** Ran: two motions that differ only in the file key have the same ballot hash, and the reader accepts the `file` header on both |
| Two posts to different people | **No.** Both can name the same file and show different pictures. Someone who compares the names is misled |
| Anything later that names a file by its hash, such as an offer, a store for blobs, or video | **No**, unless its author remembers |

The motion misleads nobody today. The app shows no picture in a motion, and
`writeItem` refuses to write one. But nothing in the format stops another reader
from showing it, and then its author could change the picture under the votes.

**Why now.**

1. "Can media be signed?" in `blob-storage.md` rests on "the name fixes the
   bytes". People will read that as "fixes the picture", as it does for a
   public image.
2. A rule that each new hash has to remember is easy to miss. The first version of
   this change missed it for trust marks, and the ballot text still leaves the
   key out.
3. Nothing is published yet, as far as I can see: the only `.sealed` file in
   the checkouts and in the history of this repository is the test's. I did
   not look at what is on any host.

**What I recommend.** It is the construction that a private item already has:

1. The file is `commit`, 32 bytes, and then the encrypted bytes. `commit` is the
   SHA-256 of `nntp2 private file commit 1`, in ASCII, and then the file key.
2. `commit` is the additional data of the encryption.
3. A reader checks `commit` against the key in the header first, and treats the
   file as missing when it differs.
4. A file is then a power of two plus 48 bytes, not 16.

**Why that works, and what it costs.**

1. Two keys for one file would need two keys with one SHA-256.
2. An onlooker learns nothing new: `commit` is the hash of 32 random bytes that
   nobody else has. The same picture sealed twice still shows no link.
3. It costs 32 bytes for each file, a new test file, and changes to
   `isSealedFileSize`, `MAX_SEALED_FILE_BYTES`, the format, the plan and the
   sizes in the tests.
4. The `file` lines in the text hash are then not needed: the body names the
   file, and the name fixes the picture, as for a public image. Taking them out
   again also ends the fault in item 4 of "What an older reader does", where an
   older nntp2 shows a good mark as one on another text. Keeping them does no
   harm but that one.

**If it is not taken**, the format should say under "Sealed files" that the name
does not fix the picture, and that whatever vouches for a sealed file has to take
in its key. The ballot text then needs a decision too: refuse a `file` header on
a private motion, or say that a motion shows no image.

**A test for it:** a file made for two keys opens with neither or with one. The
test can hold such a file ready-made, so it does not need the search.

#### 2. Low. The format and the code count "the first four" differently

`docs/format.md:865`, rule 4 for readers of sealed files, and `src/item.ts:529`.

1. The format says to use the first four values of the right form, and the first
   of two that name the same file.
2. For files A, A, B, C, D, that reads as A, B, C. The code gives A, B, C, D.
   Ran.
3. What goes wrong: another reader that follows the words shows one picture
   fewer. It also works out another text hash, so a mark that holds in one
   reader is for another text in the other.
4. No test notices when the code is changed to the other reading.
5. The code's rule is the better one. The format could say: "Use the first value
   for each file, and the first four files."

#### 3. Low. Scaling a large WebP writes the open picture to a temporary file

`src/own/scale.ts:38`.

1. sharp uses libvips. For a WebP that takes over about 100 MB once decoded, it
   puts the pixels in a file in the system's temporary directory.
2. Ran, with nothing set: a WebP of 7000 by 5200 pixels and 767,658 bytes made a
   file of 109,200,248 bytes, which is every pixel. It was deleted at the end. A
   crash could leave it there.
3. With the threshold forced down to 1 byte, a rotated JPEG, a progressive JPEG,
   an interlaced PNG and a GIF made no file. Only the WebP did.
4. "How the app shows one" in the plan says that the server never writes an
   opened image to a file. This is the author's own picture before it is sealed,
   so it is close to that promise and not a clear breach.
5. What goes wrong is small: the user usually has the picture on the same disk.
   One pasted into the page, or on an encrypted volume, is the exception.
6. A fix to try: set `VIPS_DISC_THRESHOLD` very high before sharp is loaded, or
   refuse a picture with too many pixels. I did not test either.

#### 4. Low. Four breaks that no test notices

Each was made alone, and `sealedfile`, `private`, `trustmarks`, `formats`,
`signing` and `privateposts` still passed.

1. `src/item.ts:390`: `writeItem` no longer refuses a plain image in a private
   item. The test gives the plain name without a key, so the check of the key
   catches it. Give it a key, and the test covers both.
2. `src/seal.ts:136`: `pad` fills with other bytes than zeros. The format says
   zeros, and no reader checks. Decrypt a sealed file in a test and look.
3. `src/seal.ts:290`: `openFile` takes a file of any size. `checkFile` refuses
   one before it, and that check has a test.
4. `src/own/items.ts:406`: an edit takes the oldest key for a file and not the
   latest version's. The two differ only for a file with two keys, so finding 1
   would end this one.

#### 5. Low. The file that pins the bytes is not where the skill looks

1. `test/sealed/` has one sealed file, with its key in `sealedfile.test.ts`. It
   pins the label, the empty salt, the nonce, the padding and the order. That is
   what is needed for the file itself.
2. No file in `test/formats/` has a private item with an inner `file` header.
   That header is only pinned by tests that write and read it with the code of
   the same day.
3. A signed private post with one picture in `test/formats/1/` would pin the
   post, the header and the file together. Make it after finding 1 is settled.

### The questions

#### 1. Signatures: yes

1. Nothing in the signing changed. `readItem` checks the signature over the
   exact bytes before it opens anything.
2. A sealed file has no signature of its own. The chain is: the signature covers
   the sealed body, the body holds the name and the key, and the name is the hash
   of the file. It is as good as a signature on the stored bytes. For the picture
   it also needs the key, which is finding 1.
3. A trust mark is its own `type`, and its hash is in a signed item, so it cannot
   pass for something else.
4. Tests: "a sealed file that is not what its name says...", and "a mark on a
   private post does not hold once its author changes the key of a picture".

#### 2. Keys: yes

1. The file key is 32 bytes from `crypto.getRandomValues`, made in `sealFile`. It
   is used for one thing: as the input of HKDF.
2. The label `nntp2 private file 1` is used nowhere else. Using the slot's label
   in its place fails two tests.
3. Nothing is joined to the label, so two inputs cannot run together. A later
   `nntp2 private file 10` would be another info of another length, and gives
   another key.
4. The labels of the slot and the post are followed by other data, and neither
   can equal this one: they differ in the word after `private`.

#### 3. Encryption: yes, except that one file can have two keys

1. Every path to `sealFile`: `sealImage`, from `writeOwnPost`. There is no other.
   Each call makes a new key.
2. A retry seals again, with a new key. An edit names the same file with the same
   key, and encrypts nothing. An upgrade seals the post again under a new salt,
   and leaves the file alone. The same picture twice in one post is two files.
3. All readers of one version see the same picture, as finding 1 explains. Across
   versions and across posts an author can give different ones. For a trust mark
   the text hash catches that.
4. A fixed file key fails a test. So does dropping `commit`, dropping the
   additional data, or using a salt twice in the private item.

#### 4. Randomness: yes

It is all `crypto.getRandomValues`. `sealFile` and `sealImage` take no key, and
return the one they made.

#### 5. Other people's keys: yes

1. A file key that is not 64 lowercase hex characters makes the header ignored,
   and the post still shows. Tested.
2. A well-formed key that is wrong gives a missing picture. Tested.
3. A weak key, such as all zeros, harms only the author who chose it.
4. Someone who copies another person's sealed file into their own tree can name
   it only with a key they have. A reader has it, and could copy the picture
   anyway.
5. Encryption keys in profiles and slots did not change.

#### 6. Bad input: yes

1. A file that is cut short, changed, of a wrong size or with a wrong length
   inside is a missing picture, and never an error that reaches the feed. Tested.
2. A header given twice, of the wrong shape, or a fifth one is ignored. Finding 2
   is about how the count is worded.
3. A sealed file over 8,388,624 bytes is refused before it is read, and a static
   host is cut off at that size.

#### 7. The secret: yes, except for finding 3

1. The file key goes from `sealFile` to the inner header, and from there to the
   item in memory. `itemView` lists its fields one by one and leaves it out. The
   key is in a `Map`, which JSON shows as `{}`.
2. It is in no address: the page asks by author, name, item and version.
3. It is in no error. `file get` says the same thing whatever is wrong.
4. Putting the key in a view, or in the error of `file get`, fails a test.
5. The opened image is sent with `no-store` and `same-origin`, so another site
   cannot load it to learn whom the user reads.
6. The opened post is remembered in memory with its file keys, by the hash of the
   file, as before.

#### 8. What shows: yes, as the format says

1. An onlooker sees each file, its size to a power of two, and that it came with
   the private item in the same commit. So the number of pictures in a post
   shows too.
2. The two sizes tell a picture over 262,140 bytes from a smaller one. With four
   pictures the mix of sizes says a little more. The format and
   `PRIVATE_WARNING` promise nothing beyond that.
3. The README still says that a private post cannot have images, while
   `nntp2 post create` can now write one. The plan leaves that to the later
   stage. Until then `PRIVATE_WARNING` is the only place that tells a user what
   shows.

#### 9. For good: partly

1. What can never change: the label, the empty salt, the nonce, the tag at the
   end, the length and the padding, the lowest size, the name, and the form of
   the inner `file` header.
2. `test/sealed/` pins the file. The header is finding 5.
3. That the file does not commit to its key would also be for good. That is
   finding 1.

### The list under "Review" in the plan

1. **Zero nonce:** sound, as each key encrypts one file. No path encrypts twice.
2. **No additional data:** enough to tie the file to the post, because the post is
   signed and names the hash of the file. A file alone does not say which post it
   is for, and that is wanted: it shows an onlooker nothing.
3. **Same file and key in a later version, for other readers:** sound. A new reader
   gets that picture and nothing else of the older version. Someone left out
   keeps what they had.
4. **Padding:** correct at both edges, 262,140 and 262,141 bytes, and tested.
5. **Where the key goes:** nowhere it should not. See question 7.
6. **Two keys:** true, and it takes seconds. The text hash is not all that has to
   take in the key: the ballot text would too. See finding 1.

### The questions of private-posts-review that this touches

1. **Question 9**, that each key encrypts one text: holds for the new key.
2. **Question 11**, that every reader sees the same post: holds, and now carries
   the file keys as well.
3. **Question 18**, padding that is not checked: the same for files. Nothing
   relies on a sealed picture having one form.
4. **Question 21**, no secret in an error or a file: holds, except for finding 3.
5. The rest are about the key exchange and the slots, which did not change.

### Compared with published constructions

| Here | Published | How it differs |
|---|---|---|
| Key from the file key | HKDF-SHA-256, RFC 5869 | Empty salt, which section 2.2 allows. The input is already random |
| Encryption | AES-256-GCM, NIST SP 800-38D | The nonce is always zero. That is allowed only because each key is used once |
| No commitment | RFC 9771, "key commitment" | The property is missing |
| The commitment in finding 1 | the generic fix in Albertini and others, 2022 | Theirs derives it. This one is a plain SHA-256 with a label, as `commit` in a private item is |

SP 800-38D and RFC 5869 are cited from memory. I looked up RFC 9771 and the
paper through search results, and did not read either in full.

### The breaks

31 breaks, one at a time, in copies. 26 were noticed. The other five are
"the first four" in finding 2 and the four in finding 4.

1. In `src/seal.ts`: a fixed file key, another label, the size, the length, the
   padding, `commit`, the salt and the additional data.
2. In `src/image.ts`: the kind, the limit, the hash, the size and the cleaning.
3. In `src/item.ts`, `src/private.ts` and `src/trustmark.ts`: each rule for a
   `file` header, for the writer and the reader, and both parts of the text hash.
4. In `src/tree.ts`, `src/feed.ts`, `src/own/items.ts` and `app/api.ts`: a file
   opened for another version, the key in a view or an error, the key that an
   edit keeps, and the two headers of the answer.

### Needs a person who knows cryptography

1. **The commitment in finding 1, before it is built.** `commit` and the
   encryption key are both made from the file key, one by SHA-256 and one by
   HKDF-SHA-256. I know of nothing against it, and a private item does the same,
   but I have no published proof of this exact pair. Deriving both with HKDF and
   two labels is the usual form, and may be the better choice.
2. **The questions marked (R) in private-posts-review.** They are still open, and
   the file key is only as safe as the post that holds it. The one about
   `MLKEM768-X25519` matters most.

### Not checked

1. `npm run check`, the app and the walkthrough, as asked.
2. sharp's codecs themselves, and its temporary files on Windows and Linux.
3. Whether any sealed file is already on a host.
