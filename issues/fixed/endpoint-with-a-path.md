# An endpoint with a path puts every file in the wrong place

Level: low
Confirmed: no

## Where

`repository init` with `--endpoint`, in `src/verbs/repository.ts` and
`src/own/target.ts`, and `s3Target` in `src/targets/s3.ts`.

## What happens

An endpoint such as `https://<account>.r2.cloudflarestorage.com/<bucket>`,
which is what Cloudflare shows as a bucket's S3 address, is taken as it is.
Each file then goes to `<endpoint>/<bucket>/<file>`, which is a directory
named after the bucket inside the bucket. Listing the bucket fails, and
nobody can read the files at the public address.

## How to see it

Run `repository init files+https://<public address>/ --endpoint
https://<account>.r2.cloudflarestorage.com/<bucket> --region auto --bucket
<bucket>`, then `repository test`. "Anyone can read it" fails, and nothing says
that the endpoint is wrong.

## What should happen

`repository init` refuses an endpoint with a path, a query or a fragment, and
names the address without them: "The endpoint is the service's address
alone, with no bucket in it: https://<account>.r2.cloudflarestorage.com".

## Result

`endpointFrom` in `src/targets/target.ts` already refused an endpoint with a
path, a query or a fragment, but its message gave only an example address. It
now names the user's own endpoint without them, as above. A name or password
in the address is left out of the message too.

The test is in `test/s3.test.ts`.
