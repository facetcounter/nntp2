# Get what another computer published at a static host

When another computer of the user published to a folder, a bucket or a web
server, a publish from this one is refused, and says to set the repository up
again from what is there. On a git host a publish gets it by itself, as
[pull-loses-memory](../done/pull-loses-memory.md) built. A static host should
do the same, so that nobody sets up again to go on.

## Open questions

1. What to get it from. A static host has the files that the index names and
   no history, so there is no commit that both computers share, and nothing
   says which of two versions of a file came first.
2. Whether the place can hold the commits too, such as a bundle beside the
   tree, and what that tells whoever reads it.
