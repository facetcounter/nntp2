# Tests that the review of private posts found missing

## Goal

The first pass of the review of private posts found checks that no test
notices when they are gone. Each one that can be reached has a test that is
about it, so a later change cannot drop it in silence.

## Design

The findings are in the
[record](../../reviews/crypto/2026-12-28-private-posts-first-pass.md), and the
answers behind them in the [review](../reviews/private-posts-review.md). The
code is right in each, so nothing in `src/` or `app/` changes.

1. A test that needs a slot or a post key made wrongly builds it by hand from
   the [format](../../format.md), and not with `src/seal.ts`. It then holds the
   code to the format too.
2. A guard that nothing can reach gets no test, and the result says why.

## Steps

1. Finding 5: slots whose key leaves out the 1,120 bytes, the reader's key or
   the item key.
2. Finding 7: the lengths of an encryption key and of a public key.
3. Finding 9: a sealed text that opens under two keys.
4. Finding 10: the four guards, as far as they can be reached.
5. Finding 12: the order of three slots.
6. Finding 15: a body that was changed after it was signed is never opened, by
   `readItem` or by an upgrade.
7. Finding 16: a text whose post key leaves out the item key, or has another.

## Tests

Break each check alone, see its test fail, and undo the break.

## Docs and skills

None.

## Done when

Each break makes the test for it fail, and `npm run check` passes.

## Result

Built on 2026-12-28, but for step 3. The tests are in `test/private.test.ts`,
`test/ref.test.ts` and `test/upgrade.test.ts`. Each check was broken alone, and
its test failed.

1. **Finding 9 has no test.** None was written. It is still open in the record,
   and has a stub, `sealed-text-two-keys-test`.
2. **Finding 10 has tests for two of its four guards.** They are the check for
   1 to 255 keys in `seal`, and "is cut short" in `partsOf`. Without the second,
   the check for a power of two refuses the same bytes, so its test goes by the
   words of the error. Nothing can reach the other two, both in `unpad`:
   1. `padded.byteOffset`. `unpad` is not exported, and its one kind of input
      is what `decrypt` gives, a new array over the whole of its own buffer, so
      the offset is always 0.
   2. The guard for fewer than 4 bytes. The callers refuse a padded text of
      less than 1,024 bytes in an item, 10,240 in the memory and 262,144 in a
      file, before they decrypt.
3. **Finding 7.** Something else refuses a bad encryption key when the
   `ENCRYPT_KEY` pattern is gone, so its test goes by the words of the error.
   The test for `PUBLIC_KEY` is on `parseRef`, because the key of a sealed text
   rests on the length there.
4. **Finding 12.** The test with three slots takes the place of the one with
   two. It wants all six orders, so a shuffle that only turns the slots round
   fails too.
5. **Finding 15.** The tests also count the slots that are tried: none is,
   before the signature is known to be good.
