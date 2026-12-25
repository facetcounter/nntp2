# Paste a token or a key in the app

## Goal

Someone who publishes to Codeberg, another git host or a bucket pastes the
token or the key into the app, or into the command line when it asks, and can
publish. Nobody has to find and edit a hidden file, or start the app again.

## Design

Every place but GitHub and a web server needs something in `.env`, which the
user writes by hand: see "A token for a git host" and "Publishing to a static
host" in the [README](../../README.md). This plan writes it for them. The
file, the names in it and what reads it stay as they are, so what someone wrote
by hand goes on working.

[deploy-hosts](../ready/deploy-hosts.md) and
[connect-an-account](../ready/connect-an-account.md) wait for this plan. Both ask for a
token or a key, and the rules for taking one are made once, here.

### The words

It is called a sign-in, in the app, the commands and the code. "The secret" is
the user's private key everywhere else in this project. That one is never
pasted, and no route takes it.

### The verbs

In `src/verbs/signin.ts`:

1. `sign-in set` keeps one, in place of one that is there. It takes one of:
   1. `host` and `token`, for a git host. For `github.com` it is
      `NNTP2_GITHUB_TOKEN`. For any other it is the entry of that host in
      `NNTP2_HOST_TOKENS`, and the other entries stay as they are.
   2. `name`, `keyId` and `secret`, for a bucket: `NNTP2_<NAME>_KEY_ID` and
      `NNTP2_<NAME>_SECRET`. Without `name` it is `S3`, as in
      `repository init`. Both lines are written together or neither is.
2. `sign-in list` gives, for each sign-in, the host or the name, the names of
   its lines, and whether it comes from `.env` or from the environment. It
   gives no part of any value, not even its last characters.

The commands are `nntp2 sign-in set <host>`, `nntp2 sign-in set --bucket
[<name>]` and `nntp2 sign-in list`. `set` asks for the values on the terminal
and does not show them. With no terminal it reads them from standard input, one
on each line. It never takes one as an argument, which the shell would keep.

Both verbs work before the user is set up, because the setup screen needs them.

### What is refused

Nothing is written, and the message names the line and never the value, when:

1. The name of the line is set in the environment that nntp2 was started with,
   which is `startEnv` in `src/config.ts`. It wins over `.env`, so what was
   pasted would never be used.
2. A value is empty, or has a space, a line break, a quote or anything outside
   printable ASCII in it. Spaces at its ends are taken off first, because a copy
   often brings them.
3. A value is the user's own private key, which is compared with the key file.
   Do not refuse everything that looks like one: 64 hex characters is also what
   some services give as the secret of a bucket's key.
4. The host is not one that `hostTokens` takes, or `NNTP2_HOST_TOKENS` cannot
   be read as it is. The message then says to mend that line by hand.

### Writing `.env`

`src/dotenv.ts`, which nothing else writes with:

1. Read the file, or start with an empty one. Put each new value in place of
   the line that has its name, or at the end. A second line with the same name
   is taken out, since the last one would win. Every other line stays byte for
   byte, with its comments and line endings.
2. Write the value in single quotes, so that a `#` in it does not start a
   comment.
3. Read the new text with `parseEnv` before using it. The new names must have
   the new values, and every other name the value it had. If not, stop and say
   to edit the file by hand. This is what catches a value over several lines.
4. Write it to `.env.new` beside the file, readable by the user alone, then
   rename it over the old one. Git ignores that name too. On Windows take the
   other permissions off as `createKeyFile` in `src/own/keyfile.ts` does, before
   anything is written in it. When `.env` is a symbolic link, write where it
   leads.
5. One change at a time, as for `me/`, so that two pages cannot lose each
   other's line.
6. Then put the values in `process.env`. What signs in reads them from there
   each time, so they work at once. Another server that runs from the same
   checkout, as for the simulated users, has them after it starts again.

### On the way

1. The page sends the values once, in the body of a `POST`. No route gives one
   back, and none is in a message, a log or an error. That holds for errors of
   the host too, which can repeat what they were sent.
2. The box is a password box with `autocomplete="off"`. It is emptied when the
   answer comes, whether it worked or not.
3. The query library keeps what a mutation sent. Reset this one as soon as it
   ends, so that the page does not hold the value.
4. The list of what the app did says "Kept the token for codeberg.org" and no
   more.

### The screens

One form, `app/web/SignIn.tsx`, for a token or for a key id and its secret. It
says what to allow, links to the page of the host that makes one where that is
known, and says that it is kept in `.env` on this computer, for every user that
runs from this checkout. It is in four places:

1. **Setup, "Codeberg"**: before "Make my repository", in place of the words
   about `.env`.
2. **Setup, a git repository of your own**: under "Sign in with a token",
   closed at first, because an SSH key or `gh` needs none. The host is the one
   in the address.
3. **A bucket**, in setup and in a move: in place of "This page never asks for
   it", under the fields for the bucket.
4. **The card of where you publish**: "Change the token" or "Change the key",
   for one that ran out. It is there only when that place signs in with one.

When there is one already, the form says so and is closed, with "Change it".
When it comes from the environment, it names the variable and has no box.

Keeping one does not try it. "Make my repository" and `repository test` do, and
say what the host answered.

### Left out

1. Deleting a sign-in. After a move nntp2 names the lines that nothing uses, as
   it does now, and the user deletes them.
2. Signing in through the host's own page in a browser. Each host would have to
   know nntp2 as an app, and nobody runs nntp2 to register one.
3. The keychain of the operating system. `.env` is what every tool here reads,
   and a keychain is another program on each system.
4. Finding a sign-in that another tool left, which
   [connect-an-account](../ready/connect-an-account.md) has.

## Steps

1. `src/dotenv.ts`: changing the text, then writing the file.
2. `sign-in set` and `sign-in list`, with their commands and routes.
3. `SignIn.tsx`, and Codeberg in setup.
4. The other three places.
5. The messages that tell the user to edit `.env`, such as those of
   `repository create` and `repository test`: they name `nntp2 sign-in set`, and
   in the app the form.

## Tests

1. The text of `.env`: a new line, a changed one, one that is there twice, a
   file with no line break at its end, one with Windows line endings, a value
   with `#` and `=` in it, and a value of another name over several lines. Every
   other line is the same bytes.
2. The file can be read by its owner alone, also when it was open to others
   before, and a write that fails leaves the old one.
3. One host of three in `NNTP2_HOST_TOKENS` changes, and the other two stay.
4. Each refusal, with nothing written. One set in the environment is refused by
   name. The user's own private key is refused, and another 64 hex characters
   are kept.
5. A value that can be recognised is in no answer of any route, no output of any
   command, no message and no error, also when the host refuses it and repeats
   it.
6. After `sign-in set`, a push in the same process has the new token, and an app
   that starts again has it too.
7. The page: the box is empty after a success and after a refusal, and nothing
   in the page or in the query library holds the value.
8. A request from another origin is refused, as for every route.

## Docs and skills

1. README: "Getting started", "A token for a git host", "Publishing to a static
   host" and the commands. Editing `.env` by hand stays, as the other way.
2. `.env.example`: that the app and `nntp2 sign-in set` write the file too.
3. The [app skill](../../.claude/skills/app/SKILL.md), under its rules about the
   secret: the one route that takes a sign-in, and that it gives none back.
4. The [structure skill](../../.claude/skills/structure/SKILL.md), "Settings and
   secrets": only `src/dotenv.ts` writes `.env`.
5. `plans/reviews/`: a review of the route that takes a sign-in. A fault there
   gives away someone's account at a host.

## Done when

1. Phil, on a new checkout with no `.env`, chooses "Codeberg" in setup, pastes
   a token, presses "Make my repository" and publishes, and has opened no file
   and not started the app again. Brian reads him.
2. Brian, who publishes to a bucket, presses "Change the key", pastes a new one
   and publishes with it.
3. `npm run check` passes.

## Result

All five steps are built, with the tests and the documents.

1. `src/dotenv.ts` changes the text of `.env` and writes the file. Its lock is
   `.env.lock`, beside the file, through `holdingLock` in `src/own/lock.ts`.
2. `src/verbs/signin.ts` has `sign-in set` and `sign-in list`. `Paths` has
   `startEnv`, which the command and the server give. `secretLines` in
   `src/cli.ts` asks without showing what is typed.
3. `app/web/SignIn.tsx` is the form, and `useKeepSignIn` in
   `app/web/queries.ts` has the query library forget what was sent. The form is
   in `app/web/Profile.tsx` for the three places in setup, and in
   `app/web/Place.tsx` for a move and the card. `signInOf` in `Destination`
   says which sign-in a place uses.
4. `howToSignIn` in `src/destination.ts` has the words for a sign-in that is
   missing or was refused. `src/hosts/forgejo.ts` and `gitAsync` in `src/git.ts`
   take a token out of what a host says, as `src/targets/s3.ts` did already.
5. The tests are `test/dotenv.test.ts`, `test/signin.test.ts` and
   `app/web/SignIn.test.tsx`. The review is
   [sign-in-review](../reviews/sign-in-review.md).

What differs from the plan, or is more than it says:

1. A value of its own over several lines is refused too, also when the rest of
   it would be read as nothing: part of the old value would stay in the file.
   So is a file that is not UTF-8, because other bytes in it would change.
2. `sign-in list` has a `problem` when `NNTP2_HOST_TOKENS` cannot be read. The
   list would otherwise leave those hosts out without a word.
   It also has `fixed`, the lines that the environment sets, also to nothing.
   The form has no box for a sign-in that `sign-in set` would refuse for either
   reason, and says why.
3. A host or a name that is refused is not repeated in the message, because it
   can be a token in the wrong place.
4. In a move from one bucket to another, the form says that the old place signs
   in with the same key. The app has only the key `S3`, and a move publishes to
   both places. With two keys, use `--sign-in` in the command line.
5. The message after a push that git is not signed in for, and the one of
   `repository test` for such a place, name the command alone. The card has no
   form there, because the place does not sign in with a token yet.
6. In "A git repository of your own", the form is under "Clone" and not inside
   the form for the address, because one form cannot be in another. Cloning needs
   no token.
7. `test/reading.test.ts` looked for the word "secret" in the whole environment,
   and so failed under `npm run` in a folder called `paste-a-secret`. It leaves
   `PATH` out now.

"Done when" 1 and 2 were not tried against the real Codeberg or a real bucket,
which need an account. The tests use stand-ins for them. In Chrome, a token for
Codeberg was pasted in setup on a new checkout, and was in `.env` and no longer
in the page. The part for Windows in `src/dotenv.ts` has not run on Windows.
