# Git can ask for a password for a stranger's host

Level: medium
Confirmed: yes

## Where

`quietEnv` and `wayEnv` in `src/git.ts`.

## What happens

`GIT_TERMINAL_PROMPT=0` does not stop the programs named by `GIT_ASKPASS` and
`SSH_ASKPASS`, which some editors set in their terminals. A host that answers
401 makes git ask, and what is typed goes to that host. A connection's host
can do it at every fetch. `GCM_INTERACTIVE=never` is set only for github.com.

## How to see it

1. Set `GIT_ASKPASS` to a script that writes down its argument.
2. Add a connection on a local server that answers 401. The script is called
   for a username and then a password.

## What should happen

Git never asks, for any host.

## Result

Every run of git has `NEVER_ASK` from `src/git.ts`. It sets `GIT_ASKPASS` and
`SSH_ASKPASS` to nothing, which also stops git from looking at `core.askPass`,
and sets `GCM_INTERACTIVE=never` for every host. The test is in
`test/gitmode.test.ts`.

This holds for the user's own repository too. Someone whose only sign-in to
GitHub was the one an editor gives git in its terminal now needs a credential
helper, SSH, or `NNTP2_GITHUB_TOKEN`.
