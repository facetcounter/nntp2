# Read anonymously

## Goal

Everyone's content is read the same way: anonymously, over HTTPS, with no
sign-in of any kind. The git mode, its switch and `--git` go away, and so does
trying one way of signing in after another. Signing in is only for writing
to your own repository.

## Design

The principle is in the README, under "Reading and publishing": content
repositories are public, privacy comes from encryption as in private-posts,
and nothing reads content through a sign-in that a central server gives.

### Reading

1. Cloning, peeking at and fetching a connection, `connection find` and
   `connection troubleshoot` all read without a sign-in.
   1. Each run of git that reads gets `credential.helper=` with an empty
      value, which clears every helper, including gh's.
   2. It also gets the settings in `NEVER_ASK` and no token.
   3. A repository that asks for a sign-in fails at once, with: "This
      repository asks for a sign-in. Content repositories must be public."
2. An address on github.com in SSH form is read over HTTPS, with
   `url.https://github.com/.insteadOf` for `git@github.com:` and
   `ssh://git@github.com/`, for that one run of git. The address in the
   profile does not change. An address on any other host is read as it is
   written, still with no sign-in. GitHub is the only host with this rule,
   because it is the only one with SSH addresses in profiles already. From
   now on nobody is given one: see "Two addresses".
3. Listing an account's repositories for `connection find` asks GitHub's API
   with no sign-in only. When GitHub's hourly limit is reached, it says so and
   says when to try again, from the `x-ratelimit-reset` header.
4. These go:
   1. `GitMode`, `Way`, `WAYS`, `wayEnv`, `reach` and the `mode` parameters.
   2. `ghJson` and `ask`, in `src/github.ts`.
   3. `--git`.
   4. The `git` field of the verbs, which input refuses from now on as a
      field it does not know.
   5. `app/web/GitMode.tsx`, `useGitMode`, and the `gitMode` stored in the
      browser.

### Publishing

1. `repository publish` still runs a plain `git push` to `origin`, signed in
   however git on this computer is: an SSH key, gh as git's credential
   helper, or the token in `.env`. Nothing tries a second way.
2. The token in `.env` is used for pushing to your own repository and nothing
   else. `.env.example` says so.
3. `repository create` still uses gh.

### Two addresses

`origin` is the address you push to, and also the one that "Copy my connection
info" gives to other people. With `gh` set to use SSH, people are given an
address that they need an SSH key to read. The two are now kept apart, in the
two places that git has for them.

1. `remote.origin.url` is the public address, where people read you.
   `remote.origin.pushurl` is where this computer pushes, and is set only when
   it is another one. Git pushes there by itself, and still counts what is not
   pushed.
2. `publicAddress` in `src/githubaddress.ts` gives the address people read for
   one that the user gave:
   1. Any form of an address on github.com gives the one over HTTPS.
   2. An SSH address on any other host gives nothing, because the public one
      cannot be known from it.
   3. Anything else, such as another HTTPS address or a path, stays as it is.
3. `repository init` takes the address, and `push` for the one to push to, if
   it is another. The command has `--push`.
   1. Given an SSH address on GitHub alone, it keeps the HTTPS one as `url` and
      the given one as `pushurl`. `repository create` does this too, because it
      calls the same code.
   2. Given an SSH address on another host alone, it refuses: "People read you
      over HTTPS. Give that address, and this one as the address to push to."
   3. It clones from the public address with no sign-in. A private repository
      is then found while setting up, and not by the first person who tries to
      read it.
   4. An address with a password in it is refused. This is the part of
      `docs/issues/open/credentials-in-address.md` that is about `me/`.
4. `location` in `Status` is the public address, read from
   `remote.origin.url` in the clone's own settings and put through
   `publicAddress`. `git remote get-url` would apply the user's own
   `insteadOf` rules, which can turn it back into SSH.
5. A `me/` from before this, or cloned by hand, can have SSH as its `url`.
   Nothing in it is changed. On GitHub, `publicAddress` gives the right
   address. On any other host there is no `location`, and in place of "Copy my
   connection info" the profile page gives the two `git remote set-url`
   commands that put it right.

### Troubleshooting

1. `connection troubleshoot` tests the following, and nothing else:
   1. Whether git is installed.
   2. Whether GitHub can be reached, for an address on GitHub.
   3. Whether the address can be read without a sign-in.
   4. Whether the profile is there.
   5. The copy on this computer.
2. The tests of gh, of the token and of each way go.
3. The advice for "not found" becomes: "Open the address in a browser while
   signed out. If nothing is there, the address is wrong, or the repository
   was renamed or is private. Content repositories must be public: ask its
   owner."

## Steps

1. `src/git.ts`: add an `anonymousEnv` for reading, use it in `clone`,
   `peek`, `update` and `readProblem`, and take out the modes.
2. `src/github.ts`: list repositories with the web API alone, with the
   hourly limit in the message.
3. `src/connections.ts`, `src/verbs/connection.ts`, `src/verbs/input.ts` and
   `src/cli.ts`: take out `mode`, `git` and `--git`.
4. `src/troubleshoot.ts`: the checks above.
5. `app/`: take out the switch, the hook, the `git` sent with requests and
   the stored mode.
6. The two addresses: `publicAddress`, `repository init` with `push`,
   `location` in `Status`, and a second box in the setup screen, "Address to
   push to, if it is another one".
7. The documents.

## Tests

1. Reading a connection with stand-ins for `gh` and `ssh` on `PATH` and a
   token in the environment: none of them is run, and no credential helper
   is asked.
2. A GitHub address in SSH form is read over HTTPS, and the profile keeps the
   SSH form.
3. A repository that asks for a sign-in fails with the message above, with
   no prompt, using a local HTTP server that answers 401.
4. `connection find` by username when the API answers 403 with a rate-limit
   header: the message says when to try again.
5. `repository publish` still uses the token for the push. That test stays
   as it is.
6. Input with a `git` field is refused.
7. `connection troubleshoot` lists only the checks above, for an address
   that works, one that is not found and one that asks for a sign-in.
8. The app: no switch in the header or in "Add connection", and no `git` in
   any request.
9. `publicAddress`, for each form of address on GitHub, an SSH address on
   another host, an HTTPS one and a path.
10. `repository init` with each of these:
    1. An SSH address on GitHub: `url` and `pushurl` are as above.
    2. An SSH address on another host alone, and one with a password: each is
       refused, and nothing is left behind.
    3. Two local repositories: the clone is from the first, a publish goes to
       the second, and afterwards nothing is waiting to be pushed.
11. A `me/` whose `url` is SSH on GitHub gives an HTTPS `location`, and its
    settings do not change. This also holds when the user has an `insteadOf`
    rule that turns HTTPS into SSH.

## Docs and skills

1. **README:**
   1. "Without the GitHub command-line tool".
   2. The `connection pull` item that describes `--git`.
   3. "The local app", for the top of the page.
   4. "A GitHub token".
   5. The `repository init` item, and its line in the command list.
2. **Other documents:** `.env.example`, `docs/walkthrough.md`, which clicks
   the switch, and `site/verbs.ts`.
3. **Skills:** app, commands, connections, front-end and verbs.

## Done when

1. With gh signed out, no token and no SSH key, the app adds and fetches Phil
   by his `git@github.com:` address.
2. Publishing still works with the sign-in that git has.
3. With `gh` set to use SSH, "Copy my connection info" gives an `https://`
   address, and publishing goes over SSH.
4. `npm run check` passes.

## Result

Built as planned. `anonymousEnv` and `readFrom` in `src/git.ts` do all the
reading, `ownAddresses` and `publicAddress` in `src/githubaddress.ts` work out
the two addresses, and `test/reading.test.ts` takes the place of
`test/gitmode.test.ts`. These differ from the plan or add to it:

1. The rule that reads an address on GitHub over HTTPS names the whole address,
   and not the start that all of them share. Every other address has such a rule
   too, for itself. Otherwise a user's own `insteadOf` rule, which people who
   use SSH often have, turned an HTTPS address into an SSH one.
2. An SSH address on a host other than GitHub is tried with
   `PreferredAuthentications=none`, so that a key is not used either. It can be
   read only if the host lets anyone in.
3. `publicAddress` takes a user name and a password out of an HTTPS address. A
   `me/` cloned by hand with a token in its address would otherwise have given
   the token to everyone through "Copy my connection info".
4. `Status` has `unreadableOrigin`, the SSH address that gives no `location`.
   The profile page needs it for the two commands, and `identity show` prints
   them too.
5. `onlyFields` in `src/verbs/input.ts` refuses a field that a verb does not
   know. `connection find`, `connection create` and `connection pull` use it.
   Other verbs still ignore such a field.
6. A choice of git mode that a browser kept stays in it, and nothing reads it.

It was tried against GitHub with no SSH key, no token, and stand-ins for `gh`
and `ssh` that were never run: finding, adding, fetching and troubleshooting
philLapsley by the `git@github.com:` address, and setting up from that address.
Publishing over SSH with `gh` set to use SSH, and `npm run walkthrough`, have
not been tried, because both publish.
