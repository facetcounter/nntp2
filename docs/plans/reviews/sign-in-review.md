# Review of the route that takes a sign-in

Someone who did not write [paste-a-secret](../done/paste-a-secret.md) tries to
get a token or a key back out of nntp2, to have one sent to another host, or to
damage `.env`.

A fault here gives away someone's account at a host. Whoever has a token can
change or delete the repositories that it covers, and whoever has the key of a
bucket can empty it.

## What is reviewed

1. `POST /api/sign-in/set` and `GET /api/sign-in/list`, with the check of the
   origin in `app/api.ts`: who can call them, and what they answer. Also
   `POST /api/repository/connect`, which takes a key or a token,
   `GET /api/repository/connecting` and `GET /api/sign-in/find`.
2. `src/verbs/signin.ts`: what is refused, and what each message says.
3. `src/dotenv.ts`: the text it makes, who can read the file and the
   new one in `.env.nntp2-new/` at each moment, also on Windows, and two changes at once.
4. What a host says, in `src/hosts/forgejo.ts`, `src/targets/s3.ts` and
   `gitAsync` in `src/git.ts`: a value that is encoded or cut in another way
   than the code looks for, and any message that does not go through there.
5. `app/web/SignIn.tsx` and `useKeepSignIn`: what the page and the query
   library hold after an answer, and when the page is left before one.
   `app/web/ConnectPlace.tsx` and `useConnectAccount` too.
6. `secretLines` in `src/cli.ts`: what a terminal or a shell keeps.
7. `test/signin.test.ts`, `test/dotenv.test.ts` and
   `app/web/SignIn.test.tsx`: a rule that can be broken with every test still
   passing is a finding.
8. `src/connect/`, `src/verbs/connect.ts` and `src/signins.ts`: a region or an
   address from a host that sends a key elsewhere, a bucket of someone else
   taken for the user's, and a value from `~/.aws/credentials` in a message.

The [adversarial-review skill](../../../.claude/skills/adversarial-review/SKILL.md)
says how to look and how to report. Nothing waits for this review.
