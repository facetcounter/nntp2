# Blob storage

Explore keeping media somewhere built for large files, such as S3 or
anything that speaks its protocol, in place of the content repository.
Images are in the git repository today, at most four for each post and
five megabytes each. Git keeps every one for good and a host limits how
large a repository grows, so video, audio and many images need another
place. It is the same direction as [static-hosting](../done/static-hosting.md): the
place the data is fetched from.

The images of a post need none of this to be on a CDN: they are files in the
tree, and [static-hosting](../done/static-hosting.md) publishes the whole
tree. This is for video, audio, many images, and media in private posts.

This is an exploration. It says what is known, and one thing is decided.

## Decided

Media in a private post is always encrypted, wherever it is kept: in the
content repository, in a blob store or on any other host. Each file has a
random key of its own. That key and the file's name are inside the sealed
post, and the public item names neither. A host's own access control is never
what keeps a private file private.

This is built for the images of a private post, kept in the content repository:
[private-images](../done/private-images.md). The rest of this stub is about other places and other
kinds of media.

It follows that only the author, and the people who can open the post, can
tell which stored files belong to it. Removing files that nothing names, and
refusing to publish one, have to open the author's own private posts first.

## Can media be signed?

Yes, and it already is, in the way that suits a blob store.

1. An image is named by its SHA-256, and the item names that file in a
   `file` header. The item is signed, so the signature covers the name, and
   the name fixes the bytes. See "Files" in the
   [format](../../docs/format.md).
2. A reader fetches the blob, hashes it, and shows it only if the hash is
   the name. Where the blob came from then does not matter: the host is
   trusted for nothing, as now.
3. So a blob needs no signature of its own and the store needs to know
   nothing about keys. What changes is where a reader looks for
   `<sha256>.<ext>`, and that a large file has to be hashed as it arrives.

## Can access be controlled, for private posts and groups of recipients?

Not by the store, in a way that fits nntp2. By encryption, yes.

1. What a store offers is its own: accounts, policies, and links that
   work for a limited time. Each needs someone to hand out access, which
   is the author's machine being online or a server, and the store knows
   nothing of nntp2's keys. A link is also a secret that anyone can pass
   on, and it stops working, while a post is meant to stay readable.
2. It would make the host trusted for something: keeping people out.
   nntp2 trusts a host only to store and serve.
3. The way that fits is the one private posts use. Encrypt the blob with a
   random key, store it where anyone can fetch it, and put that key and
   the blob's name inside the sealed post. Whoever can open the post can
   open the blob, so the group of recipients is the same group, with
   nothing more to manage. Adding a reader later has the same answer as
   for the post: write it again.
4. The blob is then named by the hash of its encrypted bytes, so anyone
   can check that it is whole and nobody without the key learns what it
   is.

## Is there a kind of cloud storage that can?

None that is known lets a reader in by an nntp2 key with nothing else
running. This is from general knowledge and has not been checked against
what each service offers today. Check before building on any of it.

1. **A small function in front of the store**, such as a worker at the
   edge of a network, in front of a bucket. The author publishes a signed
   list of the keys that may fetch a blob. A reader signs their request
   with their own key, and the function checks both signatures and serves
   the blob or refuses. It keeps no accounts and no state. This is the
   nearest thing to access by nntp2's own keys, and it hides from
   onlookers that the blob exists and how large it is. It is also a server
   that someone runs, pays for and trusts to keep people out, and it sees
   who fetches what: the small form of the server in [signal](signal.md).
2. **Stores where holding the name is the right to read**, where a blob is
   reached only through a long secret address that also unlocks it. That is
   encryption with the key carried in the address, which is what the
   section above already does inside the sealed post.
3. **Stores that take signed delegations between keys** in place of
   accounts. They exist, mostly to say who may write. Whether one can limit
   who reads, to a list of keys the author signs, is the thing to find out.
4. **Links that work for a limited time, and signed cookies.** Every large
   store has them. They need something to hand them out and they run out,
   so they do not suit a post that is meant to stay readable.

Whichever is used, encrypt the blob as well. A gate in front can then
fail, or the store can be copied, and the content is still closed. The
gate is for hiding signal. The encryption is the access control.

## What it costs and what it shows

1. **Signal.** An encrypted blob still shows that it exists, when, and how
   large it is, and a video is a very different size from a photo. Its time
   of upload can also suggest which private post it belongs to.
   See [signal](signal.md), whose rule for now is to accept it and say so.
2. **The author becomes a host.** Whoever owns the bucket can see who
   fetches what, when and from where. On GitHub that is GitHub. With your
   own bucket it is you, about your readers.
3. **Money.** The owner pays for what is stored and for what is fetched,
   and anyone can fetch a public blob as often as they like.
4. **Credentials.** Uploading needs a secret for the store. It goes in the
   `.env` file: [env-file](../done/env-file.md).
5. **Removal.** Deleting from a bucket really deletes the bytes there,
   where git keeps them in its history. Copies others made still remain.
6. **Cleaning.** An image is cleaned of what the camera wrote before it is
   stored. That has to happen before it is encrypted, and each new kind of
   media needs its own cleaning, written as carefully as `cleanImage`.
7. **Checking.** `repository verify` reads what is inside every image
   today. It cannot look inside an encrypted blob, only hash it.

## Open questions

1. How a reader finds a blob: a second location in the profile, beside the
   one for the content repository, or a whole address in the item?
2. Whether small images stay in the content repository and only large
   media go to the store, or everything moves.
3. Which kinds of media, and the limit for each.
4. Whether a blob can be fetched in pieces, to play a video without all of
   it, and how a piece is checked against a hash of the whole.
5. Whether a copy of a connection's blobs is kept locally, as a copy of
   their repository is, or fetched when shown. Fetching when shown tells
   the host what you are reading.
6. Whether this waits for static hosting, since both change what a
   `location` is.
7. Whether a gate in front of the store is worth running, for the signal
   it hides, given that encryption already controls who can read.
