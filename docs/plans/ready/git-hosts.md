# Any git host

## Goal

A user can keep their content repository on GitHub, on Codeberg or on any
other git host, and setting it up is as easy on Codeberg as on GitHub. People
on different hosts read each other without noticing.

## Design

Publishing and pulling use plain git, so a repository on any host should work
today by giving its URL to `repository init`. What is for GitHub alone is
making the repository, the token in `.env`, some messages and the installer.
This plan changes those. The format does not change: a `location` is a git
URL already.

Reading needs nothing here: every host is read over HTTPS with no sign-in. A
new host is one more destination, as where-you-publish describes them. It
fills in the same card and is one more answer to the same question, which is
why that plan comes first.

### Hosts

1. `src/hosts/` takes the place of `src/github.ts`. Each host gives the same
   three functions: the name of the account that is signed in, find a
   repository, and make one that is public and empty.
2. `github.ts` is what there is now, through `gh`. The rest of what it does,
   such as listing the repositories of an account and the checks for
   `src/troubleshoot.ts`, stays in it and is for GitHub alone.
3. `forgejo.ts` is for Codeberg, which is a Forgejo server. It uses the HTTP
   API of Forgejo, under `/api/v1`: `GET /user`,
   `GET /repos/<account>/<name>` and `POST /user/repos`. It takes the host
   as an argument, so that a server of the user's own can use it later.
   Requests go over HTTPS only and do not follow a redirect to another host,
   which would be given the token.
4. Any other host has no file: GitLab, or a Forgejo or Gitea server of the
   user's own. The user makes the repository there and pastes its URL, as
   now, and publishes with a token or an SSH key as "Tokens" says.

### Making the repository

1. `repository create` takes `host` as well as `name`: `github.com` or
   `codeberg.org`. Without it, the host is `github.com`.
2. `github.com` uses `github.ts`, and `codeberg.org` uses `forgejo.ts`. Any
   other host is refused, with: "Make the repository there yourself, then
   give its URL."
3. The checks are the ones it makes now: `me/` is free, the user is signed
   in, the repository is public, and the `branch` setting allows it.
4. "Where should your posts be kept?" in the first setup step gets one
   answer after "GitHub": "Codeberg". "A git repository you made yourself"
   stays last.
5. Codeberg gives both addresses of a repository, `clone_url` and `ssh_url`.
   The first is always the one people read. The second is the one to push to
   when there is no token to push with.

### Tokens

1. `NNTP2_HOST_TOKENS` in `.env` holds a token for each host, as
   `<host>=<token>` separated by spaces. A host is there once.
2. `NNTP2_GITHUB_TOKEN` stays the one for `github.com`, because people have
   it in their `.env`. `github.com` in `NNTP2_HOST_TOKENS` is refused with a
   message that names the other, so that there is one place for each.
3. `quietEnv` in `src/git.ts` sets up each host as it does GitHub: the token
   is given to that host alone, over HTTPS, and comes from the environment,
   so that it is never in a URL, a file, an argument or what git prints.
   `git@<host>:` and `ssh://git@<host>/` addresses go over HTTPS when the host
   has a token. Codeberg's `ssh_url` is the second kind. This is
   for pushing to the user's own repository, and reading never gets a token.
4. The token is how `forgejo.ts` signs in, and is the only way. With no token
   for the host, `repository create` says which page of Codeberg makes one,
   what it has to allow, and the line to put in `.env`.
5. A user who has an SSH key on the host needs no token to publish, only to
   have the repository made for them.
6. `destination` in `Status`, and the advice of `repository test`, know the
   token of each host as they know GitHub's.

### Messages and the installer

1. A failed push that says git is not signed in names the host in the
   `location` and what signs in there: `gh auth login` for GitHub, and a
   token or an SSH key for any other.
2. The messages that name GitHub, about an empty repository in
   `src/own/repository.ts` and about the size of one in
   `src/own/publish.ts`, say "your git host" instead.
3. The installer asks whether the posts will be on GitHub before it signs in
   to it. With another host it skips that, and says that the app explains
   the rest. `gh` is installed either way, because the list of tools is one
   list.

### Left out

1. Finding someone by their username on a host other than GitHub. "Add
   connection" takes the repository's address.
2. Moving a repository from one host to another. The address is in the
   profile of everyone who reads you, and they would stop getting anything
   new: [move-host](../done/move-host.md).
3. Images outside git: [blob-storage](../todo/blob-storage.md).
4. Publishing without git: [static-hosting](../done/static-hosting.md).
5. Having the repository made on a Forgejo or Gitea server of the user's own.
   It was in this plan, and was taken out so that this one needs no server
   to run or to test against. It is not planned: such a user makes the
   repository themselves and pastes its address.

## Steps

1. Try it by hand first, with an account on Codeberg: make a token and a
   repository, then `repository init`, publish, connect and pull, over HTTPS
   and over SSH. Fix what fails. Over SSH nothing failed: `repository init`
   with the HTTPS address and `--push` with the SSH one, a publish, Phil on
   GitHub following and pulling, and a post removed, as `codebergTest` in
   nntp2-hosting-test. Over HTTPS it needs step 2.
2. Tokens for each host, in `src/config.ts` and `src/git.ts`. Built: a
   dry-run push to Codeberg signs in with its token, to the HTTPS address and
   to the SSH one, as `x-access-token`, and a wrong token is refused. A round
   of `codebergTest` passes with the token and with SSH turned off.
3. `src/hosts/`, with GitHub moved and nothing else changed. The tests of
   `repository create` still pass. Built.
4. `forgejo.ts`, and `host` in `repository create`, its command and its route.
   Built. A repository it makes keeps `ssh_url` as the address to push to, so
   that a token sends it over HTTPS and an SSH key without a token works too.
5. The setup screen, the messages and the installer. Built. Left: "Done
   when", by hand in the app.

## Tests

1. A token is given to its own host and to no other, including one whose name
   ends the same. The tests of the GitHub token run for a second host too.
2. A bad line in `NNTP2_HOST_TOKENS` is refused without printing the token.
3. `forgejo.ts`, against a small HTTP server in the test: a repository is
   made, one that is there is used, a private one is refused, and a wrong
   token and a redirect each say what to do.
4. The server in that test has no HTTPS. The check for HTTPS is a function of
   its own with its own test, and no setting turns it off.
5. `repository create` without `host` does what it does now, and with a
   host that is neither of the two it is refused before anything is sent.
6. The setup screen sends the host that was chosen, and the installer does not
   run `gh auth login` for another host.
7. A repository made with `forgejo.ts` has its HTTPS address as the one people
   read, also when it is pushed to over SSH.

## Docs and skills

1. README: "Getting started", "Without the GitHub command-line tool" and "A
   GitHub token", which becomes "A token for a git host". `.env.example`.
2. The [commands skill](../../../.claude/skills/commands/SKILL.md): `src/hosts/`,
   and the rule that a token goes to its own host alone.
3. `docs/walkthrough.md`, where it says where the repository is made.

## Done when

By hand, with a real account: Phil sets up in the app on Codeberg, Brian is
on GitHub, and each reads the other's posts. `npm run check` passes.
