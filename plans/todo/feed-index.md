# Feed index

The server reads and verifies every tree on disk for each request to the
feed. When that gets slow, keep an index of verified items outside the
content repositories, which can be deleted and rebuilt from them, as
"Content repositories outlive the tools" in the structure skill says.

## Open questions

1. Where it lives, and how it notices that a tree changed: file times, git
   commit ids, or both?
2. At what number of items reading everything becomes too slow to bear?
