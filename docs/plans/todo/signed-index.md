# A signed state and a list of changes

A reader fetches only what changed since it last looked, and checks that
what it had plus what came is exactly what the author says they publish.
Fetching from a static host would then cost as much as what is new. A host
that hides a post, serves an old copy, or puts a single older file back beside
newer ones would be caught.

[index-json](../done/index-json.md) gives the whole list every time, and it
is not signed: a wrong one can hide a file and never forge one. On a git
host, git already sends only what is missing and checks the whole tree by
its commit id, so fetching only what changed is for static hosts first.

## Older files put back

Nothing in a user's tree says which files belong together. Each file is
signed by its author, so nobody else can make one. But someone who can write
at the user's host can put back an older file that the user signed, one file
at a time, beside newer ones:

1. The user's own tools take it for the newest after a pull. A private memory
   with an earlier `saved`, a profile with a connection that was removed, or an
   earlier version of a post comes back, and the next publish carries it on.
2. A reader of that tree is shown a mix that the author never published.
3. They can also take a file away. With no private memory there, a new process
   starts an empty one and says nothing.
4. Copies of connections are partly protected today: a copy from a git host
   never goes back to an older commit, and a copy from a static host keeps
   the profile it has when the one there has an earlier `updated`. The
   user's own repository has no such check, and no file but the profile has
   one anywhere.

The crypto review of pull request #224 found this for the
[private memory](../done/private-memory.md), as its finding 1. The format
promises only what a running app can keep, because each command is a new
process. No note of the last publish is kept on the user's computer, because
this plan replaces it.

## Decided

The user decided these on 2026-12-27:

1. Putting back a whole earlier state of a tree is not fought. Someone who
   controls the host can do it, and holding content this way has no state by
   design.
2. Putting back single files is what this plan stops: it is at least
   confusing, and can wreck what the user has.
3. The swap stays possible in the code until this plan is built.

The user decided this on 2026-12-28:

1. It is after [version 1](../done/version-1.md). It reaches people as a changeset
   with a later release.

## The idea

This is a proposal and not a decision. It answers open questions 1 and 2 in
part. `index.json` already lists every file of a tree but the private memory
with its hash, the same tree always gives the same bytes, and every publish
writes it. It is not signed and has no date.

1. A small signed file, written last at each publish, holds the hash of the
   index and the time of the publish.
2. The index itself stays as it is, unsigned, so that anyone can still make
   it again from the tree.
3. A file whose hash is not in the index that the newest record names is not
   part of what the author published. The author's own tools and every
   reader can tell, with nothing stored.
4. A reader that has seen a record with a later time can notice a whole
   earlier state, as it already does for a profile on a static host. It need
   not.
5. In computing it costs one signature for each publish.

## Open questions

1. What the author signs: a hash of the index, as the idea says, of the sorted
   list of file hashes, or of something built so that a part can be checked
   alone.
2. Where the signature lives. The profile is signed and the index names the
   profile's hash, so putting the state in the profile would go in a circle.
   The idea is a file of its own, whose name, type and checks are open.
3. Whether what is signed also serves the list of changes. It has to be chosen
   with that list in mind, so that the format changes once.
4. What a list of changes is: a file for each publish, one file that only
   grows, or a range the reader asks for. A static host answers no
   questions, so the reader has to know what to ask for by name.
5. How the reader names the point it has, and what it does when the author
   has rewritten history and that point is gone.
6. What a tool does when the sum does not come out, or with a file that is not
   in what was signed: fetch everything, leave the file out, say so, or ask the
   user. Whether that differs between the user's own tree and a connection's.
   Missing content is normal elsewhere in nntp2, and here it would become a
   fault.
7. How far a reader goes to notice an old copy that is whole and signed. A host
   that serves last week's state passes the check, and only a reader that has
   seen a later one can tell. The first point under "Decided" says that it is not
   fought.
8. Whether a git host needs this at all, for a reader and for the user's own
   tools, or whether git and its history can serve. Its commits are not signed
   with the user's key.
9. How the private memory is covered. It is not in the index today.
10. A static host is written one file at a time, so a reader in the middle of
    a publish sees a true mix. The order of the upload, and what a reader
    tolerates and for how long, need rules.
11. Whether this takes over other promises, such as rule 6 of static hosts
    about a profile with an earlier `updated`.
12. Whether [thread-in-index](thread-in-index.md) belongs here, since a
    signed index is one a reader might trust for more.
13. How much it saves. Measure a fetch from a static host with a large index
    first: see [feed-index](feed-index.md).
14. What an older nntp2 does with a new kind of signed file. It changes the
    format, so the `changing-the-format` and `crypto-review` skills apply.
