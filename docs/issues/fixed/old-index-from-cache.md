# On Google Cloud Storage, publishing twice in a minute can go by an old index

Level: high
Confirmed: no

## Where

`get` in `src/targets/s3.ts`, which `upload` in `src/own/upload.ts` reads the
index with before it puts anything.

## What happens

Google Cloud Storage keeps a copy of a file that anyone can read, for as long
as its `cache-control` says, which is a minute for the index. It gives that
copy to a request that is signed too, and `cache-control: no-cache` in the
request changes nothing. So `upload` can get an index that is up to a minute
old, although it asks the bucket itself:

1. A publish from another computer in that minute is not seen. The upload goes
   on, where it should stop with `PublishedElsewhere`, and undoes that publish.
2. A file that was changed, published, and changed back is taken to be there
   already. It is not sent, and the host has other bytes than the index says.

The old copy was seen on Google Cloud Storage. The two results are from
reading the code. Cloudflare R2, Amazon S3 and Backblaze B2 gave no old copy.

## How to see it

1. Put a file in a public bucket at Google Cloud Storage with `put`, and read
   it with `get`.
2. Delete it with `delete`.
3. `get` still gives it for a minute, and `list` does not name it.

## What should happen

`get` gives what is in the bucket now.

## Result

`get` adds a query to the address that is new each time, `x-fresh`, so no copy
is kept under it. All four hosts take it. Changed in `src/targets/s3.ts`, with a
test in `test/s3.test.ts` against a server that keeps copies as Google does.
