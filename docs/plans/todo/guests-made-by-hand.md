# Look after guests whose keys were made by hand

Someone who hosts guests in a Backblaze bucket of an account that they use for other things
makes each guest's key in Backblaze's pages, as
[backblaze-own-sign-in](../ready/backblaze-own-sign-in.md) says under "By hand". nntp2 makes
the code and can do nothing after that. When they publish in that bucket themselves, the key they
publish with could list the folders, show how much each keeps, and remove files.

A key that was made as "Read and Write" for one bucket was seen to have `listFiles`, `readFiles`,
`writeFiles` and `deleteFiles`, and no `writeKeys`, `deleteKeys` or `listKeys`. So it cannot tell what
a guest is called or whether a code has ended, and cannot end one.

## Open questions

1. Whether anyone wants it, or whether Backblaze's own pages are enough.
2. What the list shows for a guest with no label and no word on whether the code works, and
   whether nntp2 remembers the label from when it made the code.
3. Whether `guest remove` may delete the files of a folder that can still have a key. Today it
   refuses one that has.
4. What someone uses who does not publish in that bucket, and so has no key for it in nntp2.
