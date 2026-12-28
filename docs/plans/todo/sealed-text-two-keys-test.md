# A test that a private post opens as one text only

Every reader of a private post sees the same text, because the post is tied to
one key. No test has a post that was made to break this, so none would notice
if only the words of the error stayed right. This is finding 9 of the
[first pass](../../reviews/crypto/2026-12-28-private-posts-first-pass.md). A
sealed file already has such a test, in `test/sealedfile.test.ts`.

## Open questions

1. Who makes the post for the test: it was left out of
   `private-posts-review-tests`.
