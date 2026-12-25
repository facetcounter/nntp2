# One image scaler

Make an image smaller in one place. [private-images](../ready/private-images.md)
adds a scaler to the tool, for an image over the user's limit in a private
post. "Make it smaller" in the app, for an image over 5,000,000 bytes, still
draws on a canvas in the page, which no test can run and which gives other
bytes. With one scaler the page would send the file as chosen, and a command
could take a large image for a public post too.

## Open questions

1. How large a file the server takes from the page, when the page no longer
   makes it smaller first.
2. Whether a moving GIF can stay moving when it is scaled.
