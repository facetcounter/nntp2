# index.json

Build `<public key>/index.json` from the signed files, as described under "The index" in `docs/format.md`. Static hosts need it to list a user's items. `nntp2 publish` must rebuild it before it commits, once it exists.

## Open questions

1. The exact JSON shape is not in the format yet. It has to be, before any reader depends on it.
