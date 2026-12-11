# nntp2 init

`nntp2 init <git-url>` clones your content repository into `me/` and makes sure its `.gitignore` lists the key file, so a new user gets from nothing to `keygen` in one step.

## Open questions

1. Should `init` also run `keygen` when there is no key file, or leave that to the user?
