# Two kinds of odd encryption key count as usable

Level: low
Confirmed: yes

## Where

`isUsable` in `src/seal.ts`, which `src/profile.ts` asks about the `encrypt`
header of a profile.

## What happens

`isUsable` says yes to any key that Node can encapsulate to. Two kinds get
through that should perhaps not:

1. **A key whose ML-KEM half is 1,184 zero bytes**, with a good X25519 half. Its
   ML-KEM secret can be worked out from the ciphertext alone, so what is sealed
   to it rests on X25519 only. The slot holds the content key, so this weakens
   the post for all its readers. A key of 1,216 zero bytes is refused, but only
   for its X25519 half.
2. **A key spelled another way**, with the top bit of its last byte set. X25519
   ignores that bit, and the hybrid does not. The owner of the real key gets
   another secret and cannot open the post, and the author is told that they
   can.

What limits it: only a key's owner can publish it, in their own signed profile.
They could give the post away in any case, and the second kind harms only
themselves and the author who writes to them. nntp2 never makes either kind.

## How to see it

1. Take a real encryption key, and set its first 1,184 bytes to zero, or the top
   bit of its last byte.
2. Call `isUsable` with it. It gives true, and `seal` makes a slot for it.

The [first pass](../../reviews/crypto/2026-12-28-private-posts-first-pass.md) of
the review of private posts found both, and its fourth session saw both again.
No test has either.

## What should happen

What to refuse waits for the person who knows cryptography, in step 8 of the
[review](../../plans/reviews/private-posts-review.md). A check for these two
alone could miss others like them, and a key that is refused is one that nobody
can write privately to. Once that is settled, `isUsable` says no to those keys,
the format says which they are, and a test fails without the check.
