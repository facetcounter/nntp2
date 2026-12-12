# Feature walkthrough

What people can do with nntp2, as scenarios between three people:
facetcounter, brianKantor (Brian) and philLapsley (Phil). Each step says who
acts, what they press in the app, and what each person should see. Do the
scenarios in order: each one starts where the last ended.

The [README](../README.md) explains the ideas and the exact rules.

## What people can do

| Scenario | Who acts | Who sees it |
|----------|----------|-------------|
| [1. Publish a profile](#1-everyone-publishes-their-profile) | All three | Anyone |
| [2. Post, and follow someone](#2-phil-posts-and-brian-follows-phil) | Phil, Brian | Brian |
| [3. Reply and react](#3-brian-responds-and-phil-sees-it) | Brian, Phil | Phil |
| [4. Join a conversation](#4-facetcounter-finds-the-conversation) | facetcounter | facetcounter |
| [5. Be seen by some and not others](#5-facetcounter-joins-in) | facetcounter, Brian | Brian, not Phil |
| [6. Edit a post](#6-phil-edits-the-post) | Phil | Brian, facetcounter |
| [7. Take back a reaction](#7-brian-takes-back-a-reaction) | Brian | Phil |
| [8. Change a profile](#8-brian-changes-their-profile) | Brian | facetcounter |
| [9. Remove a post](#9-phil-removes-the-post) | Phil | Brian, facetcounter |
| [10. Stop following someone](#10-brian-disconnects-from-facetcounter) | Brian | Brian |

Two actions come up in every scenario:

1. **Publish** makes what you did visible to others. In the bar at the top,
   read the list of what is not published, press "Publish", read the warning,
   then press "Publish now".
   The bar then says "Everything is published".
2. **Fetch** gets what others published. Under "Connections", press "Fetch
   all". The app does not fetch by itself.

Publishing is permanent. You can edit or remove your own copy later, but not
the copies other people already fetched.

## Before you start

1. Run `npm run sim`. It opens one page for each person. Keep them side by
   side:

   | Person       | Page                  |
   |--------------|-----------------------|
   | facetcounter | http://localhost:4000 |
   | brianKantor  | http://localhost:4001 |
   | philLapsley  | http://localhost:4003 |

   The ports follow the order of the folders in `nntp2-sim/`. The lines the
   script prints say which port each person has.
2. Check that each page shows that person's handle. If a page shows a setup
   step instead, finish it first: clone an empty repository, create a new
   identity, then make a profile.

The scenarios publish to each person's real repository on GitHub.

## 1. Everyone publishes their profile

1. **Phil**, **Brian** and **facetcounter** each look at the bar at the top.
   It lists two new files: their profile, and a `.gitignore` that the app
   made to keep their private key out of git.
2. **Phil**, **Brian** and **facetcounter** each publish.

**Each sees** "Everything is published", "No posts yet", and "No connections
in your profile yet".

## 2. Phil posts, and Brian follows Phil

1. **Phil** types a title and some text at the top of "Feed" and presses
   "Post". The post appears in Phil's feed, and the bar says there is a
   change not published.
2. **Phil** publishes.
3. **Phil** presses "Copy" beside "Add me as a connection" and gives the line
   to Brian. It starts with `connection:` and holds Phil's public key,
   location and handle.
4. **Brian** pastes the line into "Connection" under "Add connection". The
   "Location" and "Their public key" boxes fill in. Changing a box changes
   the line too.
5. **Brian** presses "Add connection", checks that the public key shown is
   the one Phil gave, and presses "OK".

**Brian sees** philLapsley under "Connections" and the post in the feed.
**Phil sees** nothing new: following is one way, and Phil is not told.

## 3. Brian responds, and Phil sees it

1. **Brian** presses "Reply" under Phil's post, types a reply, and presses
   "Reply".
2. **Brian** presses "+" under the post and chooses 👍.
3. **Brian** publishes.
4. **Phil** presses "Fetch all". The reply is not there, because Phil has no
   connection to Brian.
5. **Brian** gives Phil the line from "Add me as a connection".
6. **Phil** adds Brian under "Add connection", then publishes.

**Phil sees** Brian's reply under the post, and 👍 1.

## 4. facetcounter finds the conversation

1. **Brian** gives facetcounter the line from "Add me as a connection".
2. **facetcounter** pastes it into "Connection", types "brian" into "Alias",
   and sees `alias=brian` appear in the line. Then facetcounter presses "Add
   connection".
3. **facetcounter** looks at the feed. Brian's reply is there, but above it
   is "Something by … that is not here", with the start of Phil's public key.
   facetcounter has no connection to Phil, so has no post and no name.
4. **Phil** gives facetcounter the line from "Add me as a connection".
5. **facetcounter** adds Phil, with "phil" as the alias, then publishes.

**facetcounter sees** Phil's post in place of the placeholder, with Brian's
reply under it and 👍 1. The names are "phil" and "brian", the aliases
facetcounter chose.

## 5. facetcounter joins in

1. **facetcounter** presses "Reply" under Brian's reply, types an answer, and
   presses "Reply".
2. **facetcounter** presses the 👍 on Phil's post. It now says 👍 2, and is
   marked as including theirs.
3. **facetcounter** publishes, then gives Brian the line from "Add me as a
   connection".
4. **Brian** adds facetcounter and publishes.
5. **Phil** presses "Fetch all".

**Brian sees** facetcounter's answer indented under their reply, and 👍 2.
**Phil sees** neither the answer nor the second 👍, and still has 👍 1. Phil
follows Brian but not facetcounter, and you see only what the people you
follow write.

## 6. Phil edits the post

1. **Phil** presses "Edit" under the post, changes the text, and presses
   "Save".
2. **Phil** publishes.
3. **Brian** and **facetcounter** press "Fetch all".

**Brian and facetcounter see** the new text, marked "edited". Brian's reply
says "to an earlier version", because it was written before the edit. Neither
has "Edit" under the post: only its author can change it.

## 7. Brian takes back a reaction

1. **Brian** presses their marked 👍 on Phil's post. The count drops to 1,
   and a message says copies may remain.
2. **Brian** publishes.
3. **Phil** presses "Fetch all".

**Phil sees** no 👍 at all. **Brian** still sees 👍 1, which is
facetcounter's.

## 8. Brian changes their profile

1. **Brian** presses "Edit" beside their handle, changes "About you", and
   presses "Sign and save".
2. **Brian** publishes.
3. **facetcounter** presses "Fetch all".

**facetcounter sees** the new text below "brian · calls themselves
brianKantor" under "Connections".

## 9. Phil removes the post

1. **Phil** presses "Remove" under the post, reads the question, and presses
   "Remove" again.
2. **Phil** publishes.
3. **Brian** and **facetcounter** press "Fetch all".

**All three see** a placeholder where the post was, with Brian's reply still
under it. **Brian and facetcounter** also still see facetcounter's answer.
Removing a post removes only what its author wrote.

## 10. Brian disconnects from facetcounter

1. **Brian** presses "Disconnect" below facetcounter under "Connections",
   then presses "Disconnect" again to confirm.
2. **Brian** publishes, which takes the connection out of their public
   profile.
3. **facetcounter** presses "Fetch all".

**Brian sees** facetcounter gone from "Connections", and the answer gone from
the feed. **facetcounter sees** the same feed as before: they still follow
Brian, and are not told.

## If something looks wrong

| What someone sees | What to do |
|-------------------|------------|
| Another person's change is missing | Check that they published, then press "Fetch all" |
| Someone's reply never appears | Add them as a connection |
| "another connection is already called …" | Enter an alias |
| "These stop a publish" in the bar | Fix the problems listed there, then publish |
| A warning beside a connection | Read it. If it says the public key is different, ask them before you trust it |
