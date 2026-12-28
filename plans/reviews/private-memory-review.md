# Cryptographic review of the private memory

Before people rely on the [private memory](../done/private-memory.md),
someone who knows cryptography answers what `/crypto-review` could not when
it read the plan on 2026-12-27. A wrong answer costs a new `type` and a file
that every published memory has to be sealed again under, so the sooner the
better, and it is cheapest before the first release that writes one.

## Open questions

1. Whether sealing to oneself through `MLKEM768-X25519`, as a private item is
   sealed to a reader, is the right construction. It gives secrecy and says
   nothing about who sealed, so the plan rests on the signature for that. A
   key derived from the person's secret with HKDF-SHA-256 and its own label,
   then AES-256-GCM, would also show that the holder of the secret sealed
   it, would not rest on the KEM, and would be 1,168 bytes smaller. It would
   be a second construction to keep, and would not follow a replaced
   encryption key.
2. Whether one encryption key may open private items and the memory when
   only the label of the slot key tells them apart.
3. Whether thousands of seals to one public key, all kept in the history,
   weaken anything. A publish a day for five years is about 1,800.
4. Whether padding in steps of 10,240 bytes hides enough for what the memory
   will come to hold.
5. The questions marked (R) in
   [private-posts-review](private-posts-review.md), which the memory
   inherits unchanged. If a later Node gives another key for the same seed,
   no memory opens.
6. Whether the commitment matters here. It is plain SHA-256 beside keys made
   with HKDF, as in a private item, while a sealed file uses HKDF for both. Only
   the author reads a memory, so the review of the code found nobody whom the
   commitment would protect. Someone should confirm that it takes nothing away
   either.
