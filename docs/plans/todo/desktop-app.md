# Desktop app

Give nntp2 as an app that is installed and opened like any other, in a
window of its own, for someone who will not clone a repository and run
`npm start` in a terminal. It is the same server and the same page: a shell
such as Electron carries Node, so nothing in `src/` or `app/web/` forks.

## Open questions

1. Which shell. Electron carries its own Node, which may be older than the
   one `package.json` asks for. Another shell would start Node beside it.
2. Updating. Today the user sees the commits that an update brings before
   any of them runs, as rule 5 under "Security" in the
   [app skill](../../../.claude/skills/app/SKILL.md) says. An installed app does
   not update with `git pull`, and needs its own way to keep that promise.
3. Git. The app runs the `git` on the machine. [without-git](without-git.md)
   leaves it only for publishing to a git host. Whether this app waits for
   that, or first asks for a git that is installed.
4. Where `me/`, `connections/` and the key file are, when there is no
   checkout to hold them.
5. Signing and notarizing, for each system, and who holds those keys.
6. Whether the server still listens on `127.0.0.1`, or the window talks to
   the verbs with no port at all.
