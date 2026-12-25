# A signed state and a list of changes

A reader fetches only what changed since it last looked, and checks that
what it had plus what came is exactly what the author says they publish.
Fetching from a static host would then cost as much as what is new, and a
host that hides a post or serves an old copy would be caught.

[index-json](../done/index-json.md) gives the whole list every time, and it
is not signed: a wrong one can hide a file and never forge one. On a git
host, git already sends only what is missing and checks the whole tree by
its commit id, so this is for static hosts first.

## Open questions

1. What the author signs: a hash of the index, of the sorted list of file
   hashes, or of something built so that a part can be checked alone.
2. Where the signature lives. The profile is signed and the index names the
   profile's hash, so putting the state in the profile would go in a circle.
3. What a list of changes is: a file for each publish, one file that only
   grows, or a range the reader asks for. A static host answers no
   questions, so the reader has to know what to ask for by name.
4. How the reader names the point it has, and what it does when the author
   has rewritten history and that point is gone.
5. What a reader does when the sum does not come out: fetch everything,
   tell the user, or both. Missing content is normal elsewhere in nntp2, and
   here it would become a fault.
6. Whether an old copy that is whole and signed can be told from the newest.
   A host that serves last week's state passes the check.
7. Whether a reader on a git host checks it too, or leaves that to git.
8. Whether [thread-in-index](thread-in-index.md) belongs here, since a
   signed index is one a reader might trust for more.
9. How much it saves. Measure a fetch from a static host with a large index
   first: see [feed-index](feed-index.md).
10. It changes the format, so the `changing-the-format` and `crypto-review`
    skills apply.
