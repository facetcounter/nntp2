# Checks in the cryptography have no test, and one is missing

Level: medium
Confirmed: yes

## Where

`src/seal.ts`, `src/keys.ts` and `src/signed.ts`.

## What happens

Two trials of the crypto-review skill found these. Each check below works
today, but with it taken out, the tests for its file still pass, so a later
change could lose it unseen.

1. The `.catch` around `decapsulateBits` in `open`. An author can give a slot
   an X25519 half of zeros, and decapsulating it then throws, whoever's key
   it is. Without the catch, a reader whose slot comes after it cannot open
   the post, and to everyone else it is a broken file and not a sealed one.
   The rest of the feed still shows, because `src/tree.ts` catches the error
   of each item.
2. The `catch` in `verify` in `keys.ts`, which promises never to throw. No
   key or signature that was tried makes WebCrypto in Node throw, so no test
   reached it. Without the catch, an error from WebCrypto would reach callers
   that expect only true or false.
3. `count === 0` in `partsOf`. Without it, a post with no slots is not
   refused by anyone, and each reader takes it to be for someone else.
4. The length check in `unpad`. Without it, a length that runs past the
   padding gives a shorter text, where the format says the post is wrong.
5. The check for `\r` in a header value in `parseContent`, in `signed.ts`.
   Without it, a header inside a private post keeps a carriage return.
6. The shuffling of slots in `seal`. Without it, the author's slot is always
   first, and anyone can tell it apart.

One check was missing. "Verifying" in the format says that anyone can check
the length of a private item's body without a key. `partsOf` checked only
that it was long enough, so a body with an extra byte, or padded to a size
that is not a power of two, looked like a sealed post to everyone but its
readers.

## How to see it

1. Take one of the checks out, and run the test file for it.
2. Add a byte to the body of a private item, sign it, and read it with
   `readItem` and no key.

## What should happen

Each check has a test that fails without it, and a body of the wrong length
is refused by anyone, without a key.

## Result

Each check now has a test that fails when it is taken out, and passes with it
back. Every item above was confirmed by taking its check out first. None had
to be left out.

1. `test/private.test.ts`: a post with a slot whose X25519 half is zeros,
   put first, opens for Brian and Phil, and a stranger sees it as sealed. The
   test builds it with the content key, which it catches as `seal` asks for
   random bytes.
2. `test/signing.test.ts`: `verify` returns false when `importKey` or
   `verify` in WebCrypto throws. The test makes each throw with a stand-in.
3. `test/private.test.ts`: a post with no slots is refused by Phil, and by
   `readItem` with no key.
4. `test/private.test.ts`: a length of 1,021 or of 2³² − 1 in 1,024 bytes of
   padding is refused, and 1,020 opens.
5. `test/private.test.ts`: a `title` inside a private post that ends in `\r`
   is refused.
6. `test/private.test.ts`: over 24 posts to Brian and Phil, Brian's slot is
   found in both places. A slot is told to be his when a file with only that
   slot is one he can tell was changed.

`partsOf` in `src/seal.ts` now refuses a body unless what follows the salt is
a power of two of at least 1,024 bytes, and a 16-byte tag. `pad` has made
exactly that since private posts were added, so nothing that nntp2 wrote is
refused. Every file in `test/formats/` and every private post in the tests
still opens. A test in `test/private.test.ts` shows that padding of 1,025,
1,536 or 2,047 bytes, or one byte more after the tag, is refused by anyone,
and that 2,048 opens.

The label `nntp2 private post 1` is joined to the item key with nothing
between them, so a later `nntp2 private post 10` could give the same bytes.
Changing it changes the format, so it is not changed here. It is question 7
in `docs/plans/reviews/private-posts-review.md`.
