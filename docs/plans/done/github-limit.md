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
   in the [README](../../../README.md#reading-and-publishing) says.
4. Any other error from GitHub shows as it does now.

## Result

Built from the stub, in `isLimit`, `tryAgain` and `webJson` in
`src/hosts/github.ts`. The command and the app show the same message: that
GitHub has answered as many lookups by account name as it will for now, how
long until it answers again, and that the address of the repository works at
once. The tests are in `test/reading.test.ts` and
`app/web/Connections.test.tsx`, and `connection find` in the
[README](../../../README.md) says it too.

A message about the limit was there already. These changed:

1. With no time from GitHub, it says "Try again later." It said "in an hour",
   which GitHub had not said.
2. GitHub also limits many questions in a short time, and gives how long to
   wait in `retry-after`. That is used first. The end of the hour counts only
   when no questions are left in it, because GitHub sends it with every answer.
3. A 403 with no sign of a limit now shows as "GitHub answered with the error
   403." Before, every 403 was called the limit. This is the one other error
   that does not show as it did.
