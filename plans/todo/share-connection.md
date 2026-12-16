# Share a connection

Let a user introduce one of their connections to another: "Brian, you should
read Phil". The one who is told can add that person in one step, without
being sent an address or a `connection` line some other way. It is how a new
user with one friend finds the next ones.

Everyone's `connection` lines are already public in their profile. What is
missing is a way to point at one of them, for someone, with a reason.

## Open questions

1. What is shared: an ordinary post that holds the `connection` line and shows
   as a card with an "Add" button, or a new kind of item?
2. Is it for one person or for everyone who reads the user? A post is public,
   so an introduction to one person can be read by all, unless it is a
   [private post](../done/private-posts.md). Naming who it is for is a
   [mention](mentions.md).
3. How does the reader know that it is the right person? The public key has to
   be in what is shared, and the app has to check it against the profile at
   the address before it adds anyone.
4. Which name is shown? An alias is the sharer's own name for someone, so is
   the handle shared in its place, or both?
5. The address is one that somebody else chose. Nothing may be fetched from it
   until the reader presses "Add", or a share could make their computer call
   any host.
6. Is the person who is shared told, and can they object? Their address is
   public already, but being pointed at is new.
7. What does the card show when the reader has that connection already, or
   when the repository has moved or has no profile yet?
