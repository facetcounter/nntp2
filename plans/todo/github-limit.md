# When GitHub refuses a lookup

Looking someone up by their GitHub account name asks GitHub's API, which
answers 60 questions an hour from someone who is not signed in. When it
refuses, the app says so plainly: that GitHub has answered as many lookups
as it will for now, and that the address of the repository works at once.

## Decided

1. A clear message and nothing more. nntp2 does not sign in and ask again,
   so GitHub never learns which account looked up whom.
2. The message says why the lookup failed, that pasting the address of the
   repository works now, and how long until the limit ends when GitHub
   says so, such as "Try again in 12 minutes". It does not count down or
   keep trying.
3. This is for the lookup by account name and nothing else. Content
   repositories are still read with no sign-in, as "Reading and publishing"
   in the [README](../../README.md#reading-and-publishing) says.
4. Any other error from GitHub shows as it does now.
