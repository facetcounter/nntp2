# Easier connections

## Goal

Someone adds a connection from whatever they have: a GitHub address, a GitHub
username or the line they were sent. Fetching works however this computer is
signed in to GitHub, and when it does not, the app tests what can be wrong and
says what to do.

## Design

### Finding someone

1. A new verb, `connection find`, takes `who`. For an address, it reads the
   one profile there. For a username, it lists the account's repositories
   whose names end in `-nntp2`, and reads the profile in each.
2. It gives the address to connect to, the public key and the handle, or why
   that one cannot be added. It changes nothing in the profile and keeps no
   copy.
3. A web address, such as that of a page in the repository, is taken for the
   repository. `connection create` takes the same addresses.
4. In "Add connection" a box above the others takes the address or the
   username, and fills in the rest. Every other box stays, to see and change.
5. The alias is called "Display name" in the app. It starts as their handle,
   which is guessed from the repository's name until the profile is read. A
   name that is the same as the handle is not recorded as an alias.

### Git mode

1. There are two modes, `https` and `cli`. `https` uses the address over
   HTTPS with what git has on this computer. `cli` has git sign in with
   GitHub's command-line tool, `gh`.
2. The mode is only what is tried first. A fetch or a copy that fails is tried
   the other way, and over SSH. The address in the profile never changes.
3. Only github.com has modes. Any other address is used as it is written.
4. Publishing does not use the mode.
5. A switch at the top right, and in "Add connection", chooses the mode. It is
   kept in the browser and sent with each request. Commands take `--git`.

### Troubleshooting

1. A new verb, `connection troubleshoot`, takes `who`: a connection or an
   address. It tests git, the network, `gh`, the token, each way of reading
   the address, the profile there and the copy here.
2. Each test gives what it found and, if something is wrong, what to do. One
   that fails without stopping a fetch is a note.
3. "Troubleshoot" is beside a connection that could not be fetched, and beside
   an error in "Add connection".

## Steps

1. `src/githubaddress.ts`, and the modes in `src/git.ts`.
2. `connection find`, with the list of repositories in `src/github.ts`.
3. `src/troubleshoot.ts` and `connection troubleshoot`.
4. The switch, the new box and the troubleshooting dialog in `app/web/`.
5. The documents.

## Tests

1. Addresses and usernames of every form, and text that is neither.
2. The order of the ways in each mode, and a copy and a fetch that fall back
   from HTTPS to SSH, with stand-ins and no network.
3. `connection find` for an account with none, one and several; for someone
   already added; and when GitHub refuses to answer one way.
4. `connection troubleshoot` when all is well and for each thing that breaks.
5. The dialog: each kind of text in the box, the display name, the switch, and
   the results of the tests.

## Docs and skills

README, `docs/walkthrough.md`, `site/verbs.ts`, and the app, commands,
connections, front-end and verbs skills.

## Done when

Typing a username in "Add connection" fills in the rest, a connection whose
address is SSH is fetched on a computer with no SSH key, and `npm run check`
passes.

## Result

Built as planned. `src/githubaddress.ts`, `src/troubleshoot.ts` and, in
`app/web/`, `FindConnection.tsx`, `GitMode.tsx`, `Troubleshoot.tsx`,
`useConnectionLine.ts`, `useGitMode.ts` and `useStored.ts` are new. Three
things are not in the plan:

1. Verbs have a `network` mark, for one that changes nothing and is still a
   `POST`, because a `GET` never uses the network.
2. `useStored` holds what `useAskBeforePublishing` and the git mode share.
3. The example in the box for your own handle is "enter name here", so that
   nobody takes a name in it for a value that is filled in.

It was tried in Chrome against repositories on GitHub, by username and by
address. The walkthrough script was changed for the new label, and has not
been run, because it publishes.
