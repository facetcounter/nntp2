# Without the git program

Someone who uses nntp2 should not need the `git` program on their computer.
Today it runs for nearly everything: keeping what you wrote, copying the people
you follow, and publishing. A person who only wants to read and write has to
install a tool for programmers first, and there are places, such as a phone, where it
cannot be installed at all.

Several plans meet this, so it is a plan of its own:

1. [without-node](without-node.md) cannot be done without it: a page on a phone can
   run no program. `src/git.ts` is the hard part there.
2. [desktop-app](desktop-app.md) needs it to install like any other app. Otherwise its
   installer brings git, or asks for it.
3. [key-in-the-browser](key-in-the-browser.md) needs it where there is no local app and
   the browser itself publishes. An extension that asks the local app does not.
4. [getting-users](getting-users.md) needs it for everyone who is no developer, through
   the two plans above.
5. [browser-reader](browser-reader.md) needs only a part: reading people over HTTP, with
   no clone. [web-annotations](web-annotations.md) needs it only through that reader, or
   through a key in the browser.

[static-hosting](../done/static-hosting.md) did the first piece. Someone who publishes on
a static host needs no git host, and is read by fetching files. `me/` is still a git
repository there, so the program is still needed.

## Open questions

1. Whether the app carries a git of its own, or `src/git.ts` gets a form that needs no
   program. The first is less work and is enough for a desktop app, and does nothing for a
   phone or a browser.
2. For the second, whether a git library in JavaScript does all that `src/git.ts` does, or
   nntp2 keeps what it needs in another way. It has to give the same bytes, and both forms
   would run against the same tests.
3. What `me/` is without git. It is what tells saved work from published work, puts back
   what is discarded, keeps the history, and holds some settings and the locks.
4. What stays git for those who publish to a git host. Something has to push there: git
   over HTTPS from a library, or the host's own API, which differs for each host and has
   limits.
5. How it signs in there. Today git does, with an SSH key, a helper or a token, and the
   person who has set that up should not have to do it again.
6. How people on a git host are read: a clone and its history, or their files over HTTPS as
   on a static host. nntp2 counts new answers from the commit before the last fetch.
7. What happens to a `me/` and to copies that are there already, and whether a person who
   likes to use git in `me/` by hand still can.
8. How nntp2 itself is installed and updated, which is a clone and `git pull` today.
9. Whether a security fix to a git that the app carries would reach people in time.
