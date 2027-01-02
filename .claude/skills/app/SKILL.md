---
name: app
description: Read this when you change anything in `app/`: the local app's server, its JSON API, or its React front end.
---

# The local app

The local app is a GUI over the same code as the `nntp2` command. What it
does is in "The local app" in the [README](../../../README.md).

## Where code goes

1. `app/api.ts` answers each route by running the verb it names. It takes the paths as an argument, so
   tests run it against a temp content repository. `app/server.ts` only
   reads `config`, checks the origin, and hands everything else to Vite.
2. Add something the app can do as a verb in `src/verbs/`, as the
   [verbs skill](../verbs/SKILL.md) says. Do not write files, run git or check
   an input in `app/`. A feature built that way is one the command-line tool
   cannot reach, and it is tested only through HTTP.
3. `app/web/` is the React front end. It talks to the server only through
   `app/web/api.ts`, and keeps no state besides what the server last
   returned. Reload must always show the truth on disk. What the user
   chose, such as whether "Publish" asks, is in their private memory, which the
   page reads with `memory show`.
   How its components and state are built is in the
   [front-end skill](../front-end/SKILL.md).
4. The front end takes the API's types from `app/types.ts`, which takes them
   from `src/views.ts`. The only code it imports from `src/` is the format
   code, such as `src/connectionline.ts`, for display and checks, so the app
   and the files agree on what a line looks like, and code that works on what
   the page holds already, as `src/search.ts` and `withTag` do. It never
   imports a file that uses Node modules.
   `app/web/tsconfig.json` has no Node types, so `npm run typecheck`
   catches a mistake.
5. Write all code in TypeScript, in the front end and in tests.

## Security

1. The server listens on `127.0.0.1` only. Never change that to `0.0.0.0`
   or make it configurable. The API can create keys and run git as the user.
2. Every request goes through `isOwnOrigin` in `app/api.ts` before anything
   else, including the front end's files. A page on another site can make
   the browser send requests to `127.0.0.1`, and DNS rebinding can give such
   a page a matching origin. Checking `Host` and `Origin` stops both.
3. The secret must never appear in a response and must never be accepted
   in a request. A user with an existing key copies the file into place,
   and the app tells them how. `test/server.test.ts` checks every status
   response for the secret. A token for a git host or a key for a bucket is
   another thing, a sign-in. Outside `guest`, `bucket list` and `hosting create`, only `POST /api/sign-in/set` and
   `POST /api/repository/connect` take one, or the first the path of a key file,
   and `POST /api/repository/join` one in a code for a place,
   by the same rules, and all refuse the user's own secret, before it is sent
   to any host. No route gives any part of one back, also not
   in an error: take it out of whatever a host says, because a host can repeat
   what it was sent. The five routes of `guest` and `POST /api/bucket/list` take a sign-in by these rules too,
   and keep none. `POST /api/hosting/create` takes one, and keeps another that it makes, in a file. At
   Backblaze the routes of `guest` take none but `guest/code`, so whatever reaches the server needs no key there: a page that gets past
   rule 2, and any program of any account on the computer, because a request with no `Origin`
   passes. Say so where you describe the sign-in. Two of them, `guest/create` and `guest/code`, give a code, which
   has the key of a guest in it and never the sign-in of the one who shares.
   `test/guest.test.ts` and `test/hosting.test.ts` check them. `test/signin.test.ts`, `test/connect.test.ts` and
   `test/join.test.ts` check the other routes for it.
   Ask for one only with `SignIn` in `app/web/SignIn.tsx` or with
   `ConnectPlace` in `app/web/ConnectPlace.tsx`, or for a code `CodePlace.tsx`, and send it only with
   `useKeepSignIn`, `useConnectAccount` or `useJoinPlace`, which have the query library forget
   it. The sign-in of someone who hosts guests is asked for in `SharePlace.tsx`, `GuestBucketRow.tsx` and `BackblazeForm.tsx`, and the
   key of a guest in `GuestLines.tsx`. Send them with `useGuestVerbs`, `useHostingVerbs` or `useGuestLines`, which
   forget the code that comes back too. `useGuests.ts` alone holds the sign-in of each bucket and a new code, in
   the state of the tab "Content hosting for guests", so that leaving "Publishing and hosting" forgets them. Going to the other tab does not. Never put either in the
   query cache, the browser's storage or the private memory: that sign-in may do anything in
   the user's account. The memory keeps only the buckets, the name of a profile
   of Amazon's tool for each, and the label, the folder and the time of each guest. The verbs of
   `guest` write them there through `bucketsText` in `src/guests/remembered.ts`, which writes
   nothing else. Amazon is not asked before the user presses "Test", and Backblaze only once the tab is open.
   Empty the boxes of a sign-in when a try fails. `BackblazeForm.tsx` alone keeps them, because Backblaze
   shows the key once and can send the user away to verify an address or to pay.
4. Vite serves only the directories in `server.fs.allow` in
   `app/server.ts`. Never add the repository's root: `me/`, with the key
   file, is under it. Vite's own list of refused names covers `*.key`, but
   the key file's name is a setting.
5. The app gets new code only after the user has seen the commits it brings,
   and only the commit that they saw. New code can read the key file. `app
   update` therefore takes the whole hash from the page and refuses when it is
   no longer the newest one known. Never update as a side effect of anything
   else. Looking for a new version as the app opens or with a fetch is fine,
   because it runs nothing. `POST /api/server/restart` takes no commit: it runs
   only what is on disk already, as `npm start` would. Never have it fetch or merge.
6. Start the app again with `startEnv` from `src/config.ts`, and never with
   `process.env`, which holds the secrets from `.env` by then. One that is set
   wins over the file, so the app would keep an old token. Add only `PORT`, so
   that it keeps a port the user chose when it started.

## The API

1. The routes are the verbs, at `/api/<thing>/<action>`. The
   [verbs skill](../verbs/SKILL.md) says what each takes, returns and refuses.
   `app/api.ts` adds only what HTTP needs: the method, the limit on the
   body, the status code, and the headers on an image. The routes that are
   no verb are `GET /api/server`, `GET /api/ghost/progress`,
   `GET /api/repository/connecting` and
   `POST /api/ghost/hide`: only this process knows what they are about.
2. Every route returns JSON, except `GET /api/file/get/<public key>/<name>`,
   which returns an image. For one of a private post, `/<contentid>/<version>`
   of the post follows. An error is `{ "error": "<message>" }`, with 400
   for `Refused`, 404 for `NotFound` and 500 for anything else.
3. `GET` routes read only from disk and never use the network. Fetching
   from connections happens only on an explicit `POST`, such as
   `/api/connection/pull`. So do looking for someone and troubleshooting.
   Of the routes about the app itself, only `POST /api/app/check` uses git over
   the network.
4. `POST /api/repository/publish` refuses unless the body has
   `"confirm": true`. Publishing is permanent, so a stray or repeated request
   must never publish without the user pressing a button that publishes. It
   also needs `shown`, the `hash` of the `PublishState` on the screen, and
   refuses when there is something else to publish by then. With
   `"only": "profile"` in place of `shown` it can add nothing but the profile,
   so there is nothing to have been shown. `"only": "memory"` is the same for the
   private memory. `"atOnce": true` needs neither, and
   is refused unless the choice in the private memory is "at once". One publish with `shown` comes with no
   press on "Publish": that of a message sent with Return, with "Return sends" on
   and the question turned off. It is safe because the state with that `hash` held
   nothing but what the user had just sent with Return. `usePublishSent`
   checks that, and asks every time when the state holds more.
5. Serve an image only through `file get`, which gives one only for the user
   or someone in their profile, and keep every header `sendFile` sets. A stranger made the file,
   and the headers stop a browser from running it or another site from
   loading it. The key of an image in a private post stays on the server: never put
   it in a view or an address. Never write the opened image to a file.
6. Only `post create`, `photo create`, `offer create` and `event create` take a large body,
   for their images: `WITH_IMAGES` in `app/api.ts` lists them. Keep the small limit on every other route.
7. `POST /api/app/update` prepares the update, answers, and only then calls
   `restart`, which puts the new code in place and replaces the process. There
   is no server left to answer after that, so it sends the state from before its
   change. `POST /api/server/restart` does the same with the code that is on
   disk, when that is not what the server started from.
8. `restart` in `app/server.ts` closes Vite before anything else, since Vite
   would send the new front end to a page that still talks to the old server.
   It then waits for the requests that are not answered, so that a post being
   saved or published is not cut short.
9. Give whatever stops a publish a way to put it right in the page, when
   removing a file does: `removable` in `PublishState` lists those, and the
   dialog says where the file is, because it can hold something the user wants.
   Never offer it for a file in a newer format, which needs only an update.
10. `POST /api/repository/discard` deletes what exists nowhere else. It refuses
   unless the body has `"confirm": true` and `shown`, as a publish does.

## The front end

1. Show the first setup step that is not done, as `ownStatus` reports it,
   on the profile page, and send the user there from any other page but
   Settings. Do not let them skip ahead: nothing else works before the
   steps are done. When the repository holds an identity already, `committedKey`
   says whose, and the key step offers no new one. The last step is `not-published`: a profile that is saved
   and did not reach the host, since nobody could find out who wrote what came
   after it. What Settings holds, such as the look, may be what
   someone needs to get past the step they are on.
2. Commands shown to the user start with a `cd` to the directory they run
   in, using the real paths from `Status`. Build each one in
   `app/web/commands.ts`, for the `shell` in `Status`, which the server
   knows and the browser must not guess. `src/shell.ts` has the parts, and
   the messages from `src/` use them too, with `shellHere`. Quote a path with
   `shellWord`, and an address with `addressWord`, because someone else may
   have written it. Join commands with `inTurn`, or with `inTurnLines`
   for a block of them: after a new line or a `;` the next one runs although a
   `cd` failed, and Windows PowerShell has no `&&`.
3. Say when something is saved but not published. `PublishBar`, the
   line over the tabs, does this. Commit and push what they wrote only when the user
   presses "Publish" or "Fetch and publish", never as a side effect of
   saving. The exceptions are rule 5, and Return in a message with "Return sends"
   on. Start each through `useStartPublish`, with `PublishQuestion` to show what
   it asks. Show the files and the warning first, unless the user has turned
   the question off. There are two questions, one for what is public and one
   for what is private, because the warnings differ: someone tired of one has
   not yet read the other. Turning one off leaves the other on, and the dialog
   still says in one line what else goes out. `useAskBeforePublishing` keeps
   each choice for one identity on one branch, so that turning it off for an
   experiment does not turn it off for the real repository. Publish only what the user was
   shown: start the publish at once, and never after a fetch or any other
   wait in which they could write something more. Send the `hash` of the state
   that is on the screen, also when the question is off, and never one read
   after the user pressed. When a publish fails, read the state again, and leave
   it to the user to press again.
4. The profile does not wait for "Publish". Make a change that signs it with
   `useProfileChange` in `app/web/queries.ts`, which publishes it once it is
   saved. The button is the user's yes, so name it for both, as "Save and
   publish" is, put beside it what becomes public, from `src/privacy.ts`, and
   open no dialog after it. A publish that fails leaves the change saved:
   `PublishBar`, or the setup step, says why and offers to try again.
5. With "at once" chosen, which only `publishes` in `Status` says and never the
   memory that the page has read, publish after every
   change to what the user wrote, and then fetch. `useContentChange` in
   `app/web/queries.ts` does both, once the change is saved, and no dialog opens.
   Keep at most one publish and one fetch waiting behind one that runs: it takes
   along all that is saved by then. `PublishBar` shows "Publish" only while something
   waits, and says why it does. Nothing may publish on a timer. Only
   `useFetchTimer` fetches on one, and not when the user chose never.
   Going back publishes the private memory alone, with `usePublishMemory`, so that
   the user's other computers stop too.
   Read the status again when a publish or a discard fails, with `readAfterFailure`: it
   can have brought a choice first. Give a fetch that the user did not press "Fetch" for
   `looksEvery`, or each post would tell the host of nntp2's code when it was made.
   Choosing it asks, because it is the yes to every publish after it. Whoever is
   new starts with it and is not asked: `identity set` turns it on with the first
   profile, and `startsAtOnce` from `src/privacy.ts` says so beside that button.
   The checkbox in `PublishBar` and the choice under "Settings" both use
   `useWhenToPublish` and show `ConfirmAtOnce`. Do the same in anything else that
   chooses it, with `AT_ONCE_MEANS` beside it.
6. Show someone's public key, to check with them, before the button that adds
   them. Adding them publishes it, and after that it cannot be taken back.
7. Show warnings about a connection beside that connection, never as an
   error for the whole page.
8. Show strays by name only, under "Not in your profile". Never show a
   profile or content from a stray: nothing in your profile says whose it
   is.
9. Name an author in the feed only by the rules under "Trust" in the
   [README](../../../README.md): `name` from `src/feed.ts`, else the start
   of the public key. Never show the handle a stranger's profile claims.
10. Show a placeholder where content that something refers to is missing,
   and keep its replies and reactions under it. Name its author by the
   same rule as any author. A thread under a ghost's missing post is in the
   feed only with something of the user's in it: see "Ghosts" below. A missing post is normal, not an error. See
   "Reading other people's content" in the [content skill](../content/SKILL.md).
11. Respond to the version the user was looking at: send `item.key`, which
   is versioned, as the `ref`. Give `Respond` `closed` for a placeholder, and
   for what a ghost wrote on the page of ghosts: `reply create` refuses what is
   not here, and only the user's own reaction can be taken back, by the
   unversioned `missing.ref`. An edit sends the version that its form was opened on, so that
   it is refused when there is a newer one. To remove an item, leave the version out: `item remove`
   with a version removes that one, and the one before it then shows.
12. Show a connection to copy or paste as the `connection` line in the
   [format](../../../docs/format.md), not as a command. In "Add connection"
   the line is the only copy of the fields, and the boxes read and write them
   through `useConnectionLine`. A second copy of a field could disagree
   with the line. Finding someone fills in the line, which is under "More options"
   with the boxes, so the user can change what will be added. The one field kept apart is `trust`: only
   the list sets it, and `useConnectionLine` takes it out of any text that is
   typed or pasted. A line that someone sends with `trust=5` in it would
   otherwise speak for the reader. The line offered for copying has no `trust`.
13. Show other people's text in a React text node, or as Markdown through
   `app/web/Markdown.ts`. Never put it in HTML with
   `dangerouslySetInnerHTML`, and never add a plugin that lets HTML in
   Markdown through, such as `rehype-raw`. A script in a post could use the
   API to publish as the reader. Never parse a long text in the page before
   `useQuick` says that it is quick. Some Markdown takes minutes, and no check
   of the text finds all of it, so a worker that can be stopped tries it first.
   The worker has no `document`, so what `app/web/parse.ts` imports must not
   need one.
14. Never load anything from another site when showing a post, such as an
   image. It tells that site who is reading. `safeUrl` decides what can be
   a link, and `imageUrl` what can be loaded: only a file that the item names
   in a header, from this app's own server. An image of a private post is asked for
   with the version that names it, so give `Markdown` the `version`.
15. Filter the feed in the page, with `involves` in `app/web/involves.ts`,
   by public key and never by name: two people can have the same name. Show
   a thread whole or not at all, so that a reply keeps what it answers, and
   say above the feed that it is filtered. Hide a thread that is left out and
   do not take it out, or a reply or an edit being written in it is lost.
16. Keep a chosen image in the page until the post is sent. A publish commits
   everything in `me/`, so an image saved there and then dropped could be
   published. Do not make one smaller in the page for the limit of a private post:
   the server does, and `PrivateImages` in `app/web/Compose.tsx` says so.
17. Do not take the handle to match the name of the repository or of the
   GitHub account, and say so wherever the page shows two of them together.
   `handleIn` reads a handle out of a repository's name only to fill in a box
   that the user can change: the handle when the profile is made, and the
   display name in "Add connection" until their profile is read.
18. Call an alias "Display name" in the page. Someone who does not know the
   format knows what that is.
19. Offer no choice of how to sign in or how to reach a repository. Reading has
   one way, with no sign-in, and publishing is signed in however git is.
20. Put a choice about how the app behaves on the
   Settings page, `app/web/Preferences.tsx`, in a section of its own. It
   is kept in the private memory, with `useStored`, or with `repository set` when
   the commands follow it too, or in the browser when it is
   about that browser, as "Alerts" below says. It takes effect at once, with
   no "Save". What is content or is published, such
   as the handle, goes on the profile page. Leave a section out before the user
   is set up when what it keeps belongs to an identity.
21. Say beside any box that writes something private who can read it, and who
   is left out: `ChooseReaders` and `SameReaders` in `app/web/Readers.tsx`.
   Take the words from `src/privacy.ts`, which the command line uses too.
22. Look for a new version of nntp2 once when the app opens, with a fetch, and
   when the user presses "Check for updates". Without the first, the app offers
   the version it last saw, which can be days old. It tells the host of nntp2's
   code that someone has the app open, so do not look at any other time. A fetch
   that `useFetchTimer` makes looks only when nothing has for the long interval.
   The dialog that updates holds the state it was opened on: a check that ends
   meanwhile must not change what "Update now" installs, and code that changes
   on disk meanwhile must not make it the question about a restart.
   Only one that the user asked for shows an error when it fails.
23. Keep `app/web/Update.tsx` on every screen, also before the user
   is set up and under an error of the status. A profile in a newer format
   leaves nothing else that works, and an update is what puts it right.
   It offers nothing when `apart` is set, on another branch than `main` or
   with commits of its own, and says why only after "Check for updates".
24. Put a way to test a repository wherever the page says that it could not be
   read. The message says what failed, and the user needs what to do. For a
   connection, link to `testConnection` in `app/web/usePage.ts`, which opens
   the page of connections and tests it. For an address that is no connection
   yet, put `Troubleshoot` beside it. For the user's own place, link to
   `TEST_PLACE`, which opens the page of hosting and tests it: `help` in the words
   of a change puts such a link beside its failure in `Operations`. All of them
   show `Checks` from `app/web/Troubleshoot.tsx`.
25. Keep the page of connections, `app/web/ConnectionsPage.tsx`, about other
   people. Say what is known about one of them in the row under their own, where
   the warnings and the checks are. Test nobody until the user presses: a test
   tells the host who is reading. "Test all" tests one at a time, so that a long
   list does not open many connections to one host at once.
26. Say "Remove" for taking out a connection, as the verb does.
27. Say before and after a removal whether the thing was published, with
   `SENT_NOTE` from `src/privacy.ts` and the `sent` that the server gave. Never
   write "if you had published it": the user is asking exactly that.
28. Offer "Discard all" only with the list of what is not published, and ask
   first, with what becomes of each file in `discards`. Keep those that are
   `unsure` apart, because an earlier publish may have sent them. Send the
   `hash` on the screen, as for a publish. The focus goes to the summary over
   the list, which stays when the list is empty.
29. Acknowledge only when the user presses "Acknowledge", or "Confirm" on their
   own item: `app/web/Acknowledgements.tsx`. Never on opening, scrolling,
   replying or reacting, because an acknowledgement tells everyone who follows
   them, for good. Ask first, as "Questions" in the front-end skill says, with `acknowledgeWarning` from
   `src/privacy.ts`, and take the line under an item from `acknowledgedLine`,
   which the command line uses too. Say no more than the two signatures show:
   never that the reader saw the confirmation.
30. Vote only when the user presses "Vote", with `VOTE_WARNING` beside it, and
   sign a result only after showing it, sending its `shown`: `app/web/Motion.tsx`.
   Take every count and outcome from the `motion` of a thread, and count nothing
   in the page. Offer no "Edit" on a motion, and nothing on a vote or a result.
31. Mark something as trustworthy only when the user says so in the box of
   `app/web/Trustmarks.tsx`, which opens each time, because a mark speaks for
   them to everyone who follows them. Send the version that was on the screen when
   it opened. Take the words from `trustmarkNote` and `trustmarkLines` in
   `src/privacy.ts`: they name who made a mark, and never say that an item is
   trustworthy. Do not point out that nobody marked something.
32. The page asks nothing of any server but this computer's. A package that
   would fetch something, as the emoji picker would fetch its list, is given a
   file among the packages instead: `app/web/AllEmoji.tsx` imports the list
   with `?url`. Draw such a picker only while it shows, as `Respond` and
   `EmojiToBox` do.
   There can be one under every item, and each reads the list.
33. Make a link of a `#word` in a text only when the item has that tag, and
   only through `app/web/remarkTags.ts`, which finds it in the parsed words and
   so never in code. `Markdown` shows each tag that got no link in a line under
   the text, so that every tag can be pressed. An address in the text that leads
   into this app stays no link: `safeUrl` refuses it.
34. Fill the page of a tag, `app/web/TagPage.tsx`, with `withTag` from the feed
   and `messagesWithTag` from the groups, which the page already has. Threads show whole,
   and photos, offers, events and messages, which are in no thread, as one link each. A user can write a
   reply there, so a page that was open is hidden and not taken out, and so is a
   thread that lost the tag. Fill the list of tags, `app/web/TagsPage.tsx`, from
   the same two with `tagsOf`, which `tag list` uses too. Its numbers must be
   those of the pages that it leads to, so a new kind of content with tags goes in
   `withTag`, in `tagsOf` and on both pages.
35. Make a new kind of place to publish one more answer to "Where should your
   posts be kept?", in `PLACES` in `app/web/Profile.tsx`, and let it fill in the
   same card, `app/web/Place.tsx`, from `destination` in `Status`. Never add a
   mode or a switch for it: a user publishes to one place. List only what works.
   Name no place on the "Publish" button. The question before a publish says
   where it goes.
36. Make a link or a card of an `nntp2:` address only through
   `app/web/remarkLinks.ts`, and only for an item in `links` of the `ItemView`.
   `safeUrl` refuses the address, so any other shows as its words. A card, in
   `app/web/ItemCard.tsx`, shows text and never Markdown, so that no card is in
   another. Fetch a missing item only after a press on "Try to fetch".
37. Search in the page, with `useResults` in `app/web/useSearch.ts`, which runs
   `search` on the feed and the groups that the page has. Never send what is typed
   to the server, and keep no index and no list of past searches: the words of a
   private item would be in it. Show posts without waiting for the messages, and
   say that nothing was found only once both are read.
38. Lead to an item with `itemPage`. `usePlace` finds the page that has it, and
   `useOpened` marks the item, scrolls to it and gives it the focus, at each press,
   also when the address names the item already. A new kind of item, or a new place
   where items live, goes in `placeOf` there. Keep that page open when the item is
   removed, because it says what became of it.
39. Give a box that writes or edits a text that can have links the finder of an item to
   link to, with `useLinkFinder`, `LinkFinder` and `LinkHint`, and set `isPrivate`
   while what is written is private, as a message always is. The finder runs `search`
   from `src/search.ts` on what `useFeed(false)` and `useGroups(false)` give, with
   `public` unless `isPrivate`. Without the `false` it would ask the server each time
   a box opens.
40. Put text in a box for the user only with `typeInto` in `app/web/typeInto.ts`, so
   that undo takes it out again. The `onChange` of the box has to keep what it says.
41. Say what a verb that signs a text gives in `notes`, such as who cannot open what it
   links to, in the words of the change, with `withNotes` in `app/web/queries.ts`. It
   makes the result a warning that stays in the list. With "at once" a publish and a
   fetch follow, which would push it off before anyone reads it.
42. Take the words of a link that the page writes to a private item from `privateWords`
   in `app/web/useLinkFinder.ts`, and never from its title or its text.

## Ghosts

The rules are under "Ghosts" in the [README](../../../README.md#ghosts) and in
the [connections skill](../connections/SKILL.md).

1. Show the name that a connection has for a ghost only through `nameOfGhost`
   in `app/web/Ghost.tsx`, which says whose name it is. Alone, it would pass
   for a name that the user gave. The list under the ghost beside a
   connection is the one exception: it hangs from that connection's name.
2. Give `Markdown` no author for a ghost's item. It then shows the description
   of each image and asks for none: `file get` serves only the user's images
   and those of connections.
3. Mark a ghost's item with the word "ghost" as well as the colour `--ghost`.
   The button beside a connection's name, in the left column only, is an icon
   with a whole sentence as its label. It opens a list, read only once it is
   open, of the first `LISTED` ghosts under a link to all. In a thread,
   "Add…" after the ghost's name is the link to their place on the page of
   ghosts. The name is no link: it is someone else's word for them.
4. Say what reading a ghost tells their host, with `TellHost`, before a
   preview, check or lookup, until the user ticks "Don't show this again". Do not start any of them for any other reason than
   a press.
5. Show a stand-in with `StandIn` in `app/web/StandIn.tsx`, and name its ghost as
   any ghost. Its button says which reply it looks for, and there is none when
   `located` is false. A stand-in and the reply found in its place have one key,
   so `Thread` keeps the result in its own `Notice` and moves the focus there
   once the button is gone. One with `top` is at the top of a thread. Do not
   call it a post or a reply: nobody can say which it is.
6. Offer "Hide ghosts" in the line of controls of any post whose thread has
   something found in a ghost's repository, also one of yours or a ghost's, and
   of a placeholder, but not on the page of ghosts. It takes out
   what checks and lookups found.

## Messages

What a user sees is under "The page of messages" in the
[README](../../../README.md#the-local-app).

1. Say before the first message to a group what `PRIVATE_WARNING` says, and
   what `GROUP_NOTE` says about who learns what. In a group that the user has not
   written in yet, ask with both before their first message, through the
   question `messaging`: someone else may have started the group.
2. Name people with `personName` and groups with `groupName`, from
   `src/privacy.ts`. They say whose name it is for someone the user does not
   follow.
3. Give `Markdown` no author for a message. It has no images, and `file get`
   serves none of someone who is not a connection.
4. Keep every group that was open in the page, hidden, with `useVisited`. What
   the user was writing in it stays.
5. Run `group pull` after `connection pull`, and never at the same time: the
   first finds the people whom the second brought word of. `useFetchAll` does.
   A fetch is no change to the groups as far as `useGroupsBusy` goes, so the
   user can send while one runs.
6. Change the title of a group only when the user presses Return in the box that
   its heading opens, `app/web/useGroupTitle.ts`. It is a message, so the
   question of rule 1 comes before it too.
7. Do not move the focus or the page when a fetch brings messages. `Operations`, at
   the foot of the left column, says how many came.

## Photos

What a user sees is under "The page of photos" in "The local app" in the
[README](../../../README.md#the-local-app), and what a photo is under "Photos"
in the [format](../../../docs/format.md#photos).

1. Show a photo only on the page of photos, `app/web/Photos.tsx`, from
   `photos` in the feed, and in the order it has there. Sort and count nothing
   in the page: `takeApart` in `src/feed.ts` decides what a photo is, who gave
   it a heart, and that a reply or another reaction to one is in no list.
2. Show a caption as the text it is, and never through `Markdown`: the
   format says so, and a caption is cut at a length that Markdown could break.
   Make a link of a `#word` only when the photo has that tag, as for a post.
3. Make the picture that is posted in the page, with `renderPhoto` in
   `app/web/photoDraw.ts`, and send only that. The file that the user chose
   stays in the page, so what the camera wrote in it never reaches the server.
   `photo create` still cleans what it is sent, and checks that it is square
   and small enough: another program can call the route.
4. Keep everything that needs a canvas in `app/web/photoDraw.ts`. The square
   is plain numbers in `app/web/photoCrop.ts`, and a look is a plain function
   on pixels in `app/web/photoEffects.ts`, so both are tested without a
   canvas, and a test of a hook or a component mocks `photoDraw.ts`.
5. Put a look on pixels with `withLook`, and never with a filter of the
   canvas or of the style sheet. Browsers draw those differently, and the
   frame, the small squares and the file that is posted have to agree.
6. Name a look with a word of our own. Use no name, logo or icon of a product.
7. Choosing a connection at the side stays on the page of photos and filters
   it, as `toggle` in `app/web/App.tsx` does for the votes.

## Offers

What a user sees is under "The page of offers" in "The local app" in the
[README](../../../README.md#the-local-app), and what an offer is under
"Offers" in the [format](../../../docs/format.md#offers).

1. Show an offer only on the page of offers, `app/web/Offers.tsx`, from
   `offers` in the feed. Its state and who is interested are in the feed too:
   work out neither in the page.
2. Hide an offer that is filtered out, and do not take it out of the page, so
   that a reply being written under it stays. One that a link opened shows
   whatever is chosen, and when it has ended too.
3. To open a chat from another page, lead to `messageAbout` in
   `app/web/usePage.ts`, which names the item. `Messages` takes that out of
   the address and puts the words in the box with `useStart`. Never send from
   there, and never change to whom a message that is being written goes.
4. Give `TagAddress` in `app/web/Markdown.ts` the address that a tag leads to
   on a page with tags of its own, in place of a second way to draw a text.

## Events

What a user sees is under "The page of events" in "The local app" in the
[README](../../../README.md#the-local-app), and what an event is under
"Events" in the [format](../../../docs/format.md#events).

1. Show an event only on the page of events, `app/web/Events.tsx`, from
   `events` in the feed. An event of an offer is there too, and in a short row
   under its offer, in `app/web/Dates.tsx`, from `dates` of the offer. A link
   to one leads to the page of events. Its state, the order and who answered are in the feed
   too. The feed has the past ones as well, after the others, so that a link
   and a search can open one: the page and `event list` leave them out.
2. Rules 2, 3 and 4 of "Offers" hold here too. "Message" is `MessageAuthor`
   on both pages.
3. Take the people whom something new could be for from `usePeople`, and show
   them with `ChoosePeople`. "New message" and "New event" both do, so that the
   reasons beside someone are the same.
4. Give an event of an offer no choice of who it is for: it is public.
5. Do not disable an answer while another change is saved: use
   `aria-disabled`, so that it keeps the focus. Disable all three on an event
   that is past or cancelled.

## Alerts

What a user sees is under "The local app" in the
[README](../../../README.md#the-local-app).

1. Give an alert only to a message, a reply to the user and an invitation,
   which `arrived` in `app/web/arrived.ts` finds. Everything else shows only as
   the dot on its tab. An alert takes the user away from what they are doing, so
   it is for what someone sent to them.
2. Say who and what kind, in `app/web/alertText.ts`, and never a word of the
   thing or the title of a group or an event, also when it is public. An alert is
   on a screen that others may see. `Arrival` holds no words, so keep it that way.
3. Compare what the page had before a fetch with what it has after it, with
   `useWhenFetched` in `app/web/queries.ts`. Do not work it out while drawing: a browser
   holds back the timers of a hidden tab, and React draws there late.
4. Ask the browser for its permission only when the user chooses alerts under
   "Settings". One that is asked out of nowhere is refused, and then
   only the browser's own settings undo it.
5. Keep the choice with `useKept` and not in the private memory: the permission
   belongs to one browser.
6. Take what is news from the same times as the dots, `brought` of each
   connection, in `isNews` in `app/web/arrived.ts`. A change to the rule of the
   dots in `app/web/marks.ts` has to go there too.
7. Play the sound with `playSound` in `app/web/alertSound.ts`, and make the alert
   `silent` when it played, or when the user turned "Play a sound" off. Chrome on a Mac gives an alert no sound, and other
   browsers do, so without `silent` there would be two.

## Tests

1. Test routes in `test/server.test.ts` through `handleApi` on a server
   with port `0`. The last test starts `app/server.ts` itself, as
   `npm start` does, to check that the API and the front end share a port.
2. Tests of the front end sit beside its code in `app/web/`, as "Tests and
   tools" in the [front-end skill](../front-end/SKILL.md) says. When you add
   a rule under "The front end" that a page can show, add a test of it there.
3. `npm run walkthrough` runs [docs/walkthrough.md](../../../docs/walkthrough.md)
   in Chrome. `npm run check` does not, because it publishes to a branch on
   GitHub. When you change what a scenario shows, change
   `scripts/walkthrough.ts` and the document with it. `npm run smoke` is
   scenarios 2 and 3 of the same script, for a quick look. Keep it that short:
   put a new scenario after them, in `laterScenarios`.
4. Start each new scenario in the script with `await scenario(39, "…")`, with
   the number and the title of its heading in the document. That is where the
   log of the run starts timing it. A heading with no `scenario()` stops the
   walkthrough before it starts, and fails `npm test`, unless the document
   says "Only by hand" under it.
