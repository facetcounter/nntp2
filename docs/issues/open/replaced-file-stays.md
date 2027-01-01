# A publish does not put right a file that was replaced on a static host

Level: medium
Confirmed: no

## Where

`putEach` in `src/own/upload.ts`. It sends a file when it is not in the list of
the target, or when the index there has another hash for it. An image is sent
only when its name is not in the list.

## What happens

When a file on a static host is replaced and the index is not, no later publish
puts the right one back: the name is there and the index has the right hash. People
who fetch the file see that it is not what the index says, and take it as missing.
The user is told nothing, by `repository publish` or by `repository test`. It stays
so until they edit that post.

A file that was deleted does come back, with the next publish, also when that has
nothing new.

It takes someone who can write in the place: another program of the user's, whoever
owns the bucket, or whoever has the key or a code for it. It is true of a folder, a
bucket and a web server. Firebase Hosting is replaced whole, and was not looked at.

## How to see it

Publish a post to a folder with `repository init --directory`. Write something else
in `<public key>/<contentid>/1.txt` in that folder, write a second post, and publish.
The first file is still the wrong one. Delete it and publish again, and it is back.

## Why it matters

Validation and sanitization need repair as a complement. A reader that refuses a wrong
file is half of it: nobody is shown what the author did not sign. The publisher finding
the wrong file and putting the right one back is the other half. Without that, whoever
replaces a file has taken it away from everyone for good, and its author does not know.
The user decided on this principle on 2026-12-31.

## What should happen

A publish, or `repository test`, finds a file that has other bytes than the index
says, and puts the right one there. Reading every file at each publish costs too much
in a bucket. A list from S3 has the size and an `ETag` of each file, which could tell
most of them apart with no more requests.
