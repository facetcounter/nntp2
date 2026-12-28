# Publishing a post with a large image fails with "HTTP 400"

Level: high
Confirmed: yes

## Where

`push` in `src/git.ts`.

## What happens

Git sends a push of more than 1 MiB over HTTPS in chunks, with no length given
first. The server's side can refuse that, and then every publish fails with
"RPC failed; HTTP 400" and "the remote end hung up unexpectedly". An image can
be 5 MB, so one post is enough. Trying again does the same thing. It was seen
on a first publish to GitHub of one post with a 4.7 MB image, with git 2.39.2
on macOS 13.

## How to see it

1. Serve a bare repository over HTTP, from a server that answers 400 to a
   request with `Transfer-Encoding: chunked`.
2. Publish a post with an image of more than 1 MiB to it.

## What should happen

A post that keeps to the limits on images can be published.

## Result

`push` sets `http.postBuffer` to 500 MB for its own run of git, so a push up to
that size is sent whole, with its length. Nobody's git settings change. The
test is in `test/largepush.test.ts`. The limit of 60 seconds on a push is a
separate fault, in `clone-time-limit.md`.
