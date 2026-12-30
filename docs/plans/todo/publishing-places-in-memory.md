# Keep where you publish in the private memory

Where and how a computer publishes, such as the bucket, the folder or the web
server that the files go to, is in git's settings for `me/`, and each computer
is told anew. In the private memory it would be there again wherever you have
your repository and your key.

## Open questions

1. How a new computer gets the first of it. The memory is in the repository, so
   the address that people read you at has to be known, and the files fetched,
   before the place to publish to can be read.
2. What is about one computer. A folder is a path on it, and a web server is reached
   with an SSH key that another computer may not have.
3. What signs in. The settings name a sign-in, and its secret is in `.env` or in
   another tool, and never in the memory. A computer can then know the place and not
   be able to publish there.
4. What git itself needs. `origin` and the address to push to are read by git from
   its own settings, so they stay there, and two copies can disagree.
5. When a place that arrives from another computer is used. The memory comes in
   the middle of a publish, and a wrong place would send the files to it.
6. What a move does. While one goes on there are two places, and a computer that did
   not move still publishes to the old one.
7. What stays here in any case: the id of the version whose older copies could not be
   deleted, which is a note about work left over and no choice.
8. Whether it should be in every version of the memory. Each is published for good,
   so a key that leaks would also show the name of a bucket and its account.
