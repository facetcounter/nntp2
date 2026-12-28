# GitHub token in a .env file

## Goal

Let the user put a GitHub personal access token in a `.env` file, so that
the tools can clone, pull and publish on a machine where git is not signed
in to GitHub. Without one, the tools use whatever git is set up with.

## Design

"A GitHub token" in the [README](../../../README.md#a-github-token) says what
the user sees.

1. `.env` is at the root of the code checkout, and git ignores it. It is not
   in `me/`, which gets published. `.env.example` is committed, and says
   what goes in the file.
2. The tools read it at start, in `src/config.ts`, with Node's own
   `parseEnv`. `--env-file` would have to be passed by every script and
   command. Only the names listed there are taken, so a setting that belongs
   in `config/` does not work from `.env`.
3. Git is given the token by a credential helper that reads it from the
   environment, set for one run of git with `GIT_CONFIG_COUNT`. It is for
   github.com alone, and replaces the helpers the machine has for it.
4. A `location` does not change. For that run, git reads
   `git@github.com:` as `https://github.com/`. Someone with no SSH key can
   then also copy a connection whose `location` is an SSH address.
5. The token should be fine-grained, for the user's content repository alone,
   with read and write on Contents.
6. `publish` does not check that `.env` is ignored, as it does the key file.
   `.env` is in another repository, which `publish` never commits to.

## Steps

1. `.gitignore` and `.env.example`.
2. `src/config.ts`: `loadSecrets`.
3. `src/git.ts`: `quietEnv` adds the settings when there is a token.
4. `app/web/App.tsx`: the first setup screen says what signs git in.

## Tests

In `test/secrets.test.ts`, with no network:

1. Git ignores `.env` and not `.env.example`, which has no value in it.
2. A secret is read from the file, the environment wins, a name that is not
   a secret is left out, and a missing file is not an error.
3. With a token, git has it for github.com and for no other host, and reads
   SSH addresses of GitHub as HTTPS.
4. With no token, or an empty one, git gets no extra settings.
5. Settings already in `GIT_CONFIG_COUNT` are kept.

## Docs and skills

The README: "Getting started", "Configuration" and the list of files. The
structure skill, "Settings and secrets". The commands skill, "Where code
goes".

## Done when

`nntp2 publish` works with a token on a machine with no SSH key and no `gh`,
and `npm run check` passes.

## Result

Built as planned, in `src/config.ts`, `src/git.ts` and `app/web/App.tsx`.

With SSH turned off and a made-up token in `.env`, `init` cloned a public
repository from its `git@github.com:` address, and a push was refused by
GitHub with a message that does not show the token. Publishing with a real
token has not been tried.
