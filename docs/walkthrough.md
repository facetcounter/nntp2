# Feature walkthrough

What people can do with nntp2, as scenarios between three people:
facetcounter-test, brianKantor (Brian) and philLapsley (Phil). Each step says
who acts, what they press in the app, and what each person should see. Do the
scenarios in order: each one starts where the last ended.

The [README](../README.md) explains the ideas and the exact rules.

## What people can do

| Scenario | Who acts | Who sees it |
|----------|----------|-------------|
| [1. Publish a profile](#1-everyone-publishes-their-profile) | All three | Anyone |
| [2. Post, and follow someone](#2-phil-posts-and-brian-follows-phil) | Phil, Brian | Brian |
| [3. Reply and react](#3-brian-responds-and-phil-sees-it) | Brian, Phil | Phil |
| [4. Join a conversation](#4-facetcounter-test-finds-the-conversation) | facetcounter-test | facetcounter-test |
| [5. Be seen by some and not others](#5-facetcounter-test-joins-in) | facetcounter-test, Brian | Brian, not Phil |
| [6. Edit a post and its title](#6-phil-edits-the-post) | Phil | Brian, facetcounter-test |
| [7. Take back a reaction](#7-brian-takes-back-a-reaction) | Brian | Phil |
| [8. Change a profile](#8-brian-changes-their-profile) | Brian | Phil, facetcounter-test |
| [9. Remove a post](#9-phil-removes-the-post) | Phil | Brian, facetcounter-test |
| [10. Stop following someone](#10-brian-removes-facetcounter-test) | Brian | Brian |
| [11. Post a photo](#11-phil-posts-a-photo) | Phil | Brian |
| [12. Post several pictures](#12-phil-posts-pictures-with-no-text) | Phil | Brian |
| [13. Take a picture out of a post](#13-phil-takes-a-picture-out-of-the-post) | Phil | Brian |
| [14. Remove a post with pictures](#14-phil-removes-the-post-with-the-picture) | Phil | Brian |
| [15. Mention a picture on another site](#15-phil-mentions-a-picture-on-another-site) | Phil | Brian |
| [16. Edit and remove a reply](#16-brian-edits-a-reply-then-removes-it) | Brian | Phil |
| [17. Be stopped from adding the wrong person](#17-brian-adds-facetcounter-test-again-and-makes-mistakes) | Brian | Brian |
| [18. Read one person at a time](#18-facetcounter-test-reads-one-person-at-a-time) | facetcounter-test | facetcounter-test |
| [19. Fetch and publish at once](#19-facetcounter-test-fetches-and-publishes-at-once) | Phil, facetcounter-test | facetcounter-test |
| [20. Find someone by their GitHub username](#20-phil-finds-facetcounter-test-by-a-github-username) | Phil | Phil |
| [21. Find out why an address cannot be read](#21-phil-types-a-wrong-address-and-troubleshoots) | Phil | Phil |
| [22. Publish without being asked](#22-phil-publishes-without-being-asked) | Phil | Brian |
| [23. Change how the app looks](#23-brian-changes-how-the-app-looks) | Brian | Brian |
| [24. Write to one person](#24-phil-writes-to-brian-alone) | Phil, Brian | Phil and Brian, not facetcounter-test |
| [25. Write to two people, or to nobody](#25-brian-writes-to-both-and-keeps-a-note) | Brian, facetcounter-test | All three, and the note only Brian |
| [26. React to, edit and remove a private post](#26-brian-and-phil-change-what-is-private) | Brian, Phil | Brian and Phil, not facetcounter-test |
| [27. Move content to a newer format](#27-phil-moves-to-a-newer-format) | Phil, then everyone | All three |
| [28. See whom a connection answers](#28-facetcounter-test-finds-out-whom-phil-answers) | Brian, Phil, facetcounter-test | facetcounter-test |
| [29. Check a post for ghosts](#29-facetcounter-test-checks-a-post-for-ghosts) | Phil, Brian, facetcounter-test | facetcounter-test |
| [30. Test everyone you read](#30-brian-tests-the-people-they-read) | Brian | Brian |
| [31. Send each other messages](#31-phil-and-brian-send-each-other-messages) | Phil, Brian | Phil and Brian, not facetcounter-test |
| [32. Write in a group](#32-phil-starts-a-group-of-three) | All three | All three |
| [33. Discard what is not published](#33-phil-discards-what-they-did-not-publish) | Phil | Phil |
| [34. Publish everything at once](#34-brian-publishes-everything-at-once) | Brian, Phil | Phil |
| [35. Move to another place](#35-phil-moves-to-another-place) | Phil, Brian | Brian |
| [36. See an answer to someone you do not follow in its thread](#36-facetcounter-test-sees-phils-answer-to-brian-in-its-thread) | Phil, Brian, facetcounter-test | facetcounter-test |
| [37. Say how well you know someone](#37-phil-says-how-well-they-know-brian) | Phil, facetcounter-test | facetcounter-test |
| [38. Acknowledge a post, and confirm that](#38-brian-acknowledges-phils-post-and-phil-confirms-it) | Phil, Brian, facetcounter-test | All three |
| [39. Vote, and sign the result](#39-phil-starts-a-vote-among-three) | Phil, Brian, facetcounter-test | All three |
| [40. Mark a post as trustworthy](#40-brian-marks-phils-post-as-trustworthy) | Phil, Brian, facetcounter-test | Brian, facetcounter-test |
| [41. Put a post and a reply under a tag](#41-brian-and-phil-write-tags) | Brian, Phil, facetcounter-test | facetcounter-test |
| [42. Post a photo, and give it a heart](#42-phil-posts-in-the-photos) | Phil, Brian | facetcounter-test |
| [53. See every tag in use](#53-facetcounter-test-looks-through-the-tags) | facetcounter-test | facetcounter-test |
| [43. Search what you read](#43-facetcounter-test-searches) | Phil, Brian, facetcounter-test | facetcounter-test |
| [44. Link to someone's post](#44-brian-links-to-phils-post) | Phil, Brian, facetcounter-test | facetcounter-test |
| [45. Offer something, and answer an offer](#45-phil-offers-a-tin-and-a-lesson) | Phil, Brian | All three |
| [46. Publish an event, answer it, and cancel it](#46-phil-plans-a-bake-sale) | Phil, Brian, facetcounter-test | All three |
| [47. Attach events to an offer to teach](#47-phil-attaches-two-events-to-the-lesson) | Phil, Brian, facetcounter-test | All three |
| [48. Give a group a title](#48-brian-gives-a-group-a-title) | Brian, Phil | Phil, Brian |
| [49. Put a picture in a private post](#49-phil-sends-brian-a-picture) | Phil, Brian, facetcounter-test | Brian, not facetcounter-test |
| [55. Link to something in a chat](#55-brian-links-to-a-post-and-a-private-post-in-a-chat) | Brian | Phil, and facetcounter-test only the first |
| [50. Invite people to a private event](#50-facetcounter-test-invites-brian-and-phil) | facetcounter-test, Brian, Phil | All three |
| [52. See where something is new](#52-facetcounter-test-sees-where-something-is-new) | Brian, facetcounter-test | facetcounter-test |
| [54. Set nntp2 up again](#54-facetcounter-test-sets-nntp2-up-again) | facetcounter-test | facetcounter-test |
| [57. See every bucket for guests](#57-phil-sees-every-bucket-for-guests) | Phil | Phil |

Two actions come up in every scenario:

1. **Publish** makes what you wrote visible to others. In the line
   over the tabs, press "Publish", read the list of what is not published and the
   warning, which says where it goes, then press "Publish now". Your profile needs none of that: when
   you change it, or add or remove a connection, it is published by itself at
   once, and what you wrote still waits. The box at the foot of the left
   column says "Publishing…" and then "Published.", and you can go on in the
   meantime. The line over the tabs then says "Everything is published". Pressing those
   words, or "1 change not published", shows the same list at any time.
   "Don't show this again" makes "Publish" publish at once from then on.
   Leave it alone until scenario 22: the steps before it say what each
   question shows. Someone with "At once" under "Settings", as in scenario 34,
   presses nothing. In an experiment with `--empty` everyone starts with "When I
   press Publish". Without it, each person has the private memory of their real
   repository, and with it what they chose there.
2. **Fetch** gets what others published. Above your connections, press "Fetch".
   The app does not fetch by itself unless "At once" is chosen. The box says
   when it is done, and whom it could not reach.

Publishing is permanent. You can edit or remove your own copy later, but not
the copies other people already fetched.

## Before you start

1. Run `npm run sim -- --branch try-1 --empty`, with any new name for the branch.
   With `--empty`, everyone starts with only a profile that has their handle,
   whatever they have published. The command opens one page for each person. Keep them side by side:

   | Person            | Page                   |
   |-------------------|------------------------|
   | facetcounter-test | http://localhost:11119 |
   | brianKantor       | http://localhost:11120 |
   | philLapsley       | http://localhost:11121 |

   The ports follow the order of the folders in `nntp2-sim/`. The lines the
   script prints say which port each person has.
2. Check that each page shows that person's handle. If a page shows a setup
   step instead, stop the app and do scenario 1 for that person first.

The scenarios publish to a branch of each person's real repository on GitHub.
When you are done, stop the app and run `npm run experiment -- reset try-1`
to delete the branch. See "Experiments on a branch" in the
[README](../README.md#experiments-on-a-branch).

`npm run walkthrough` runs every scenario but 35 in Chrome by itself. It
checks that scenario 1 is done, and does not do it. `npm run smoke` stops
after scenario 3, and needs only Brian and Phil.

Each numbered heading here is also the name of a scenario in the log that
each run writes, and in `scripts/walkthrough.ts`, which starts each scenario
with `scenario()` and the same number and title. Change a heading in both
places: the script refuses to start when they differ, or when a heading has no
`scenario()`. A scenario done only by hand says "Only by hand" under its
heading, as 35 does.

## 1. Everyone publishes their profile

An experiment needs everyone to have published a profile, also with `--empty`,
so do this once, before the first one, with `npm run sim` and no branch. If it is
done, go on to scenario 2.

The app opens on the profile page, and stays there until these steps are done.
Only "Settings", the gear at the top of the page, opens before then.

Once someone is set up, the gear opens a menu: "Profile", "Publishing and
hosting" and "Settings". While one of those pages or the page of connections
is open, a link that closes it, such as "Close settings", is in the place of the
tabs. Where a step goes from one of them to a tab, press that link first.

1. Each person types a handle and presses "Make my repository". The app makes
   a public repository on GitHub, named `<handle>-nntp2`, or uses the one that
   is there. "GitHub" is chosen under "Where should your posts be kept?".
   "Codeberg" makes the repository there instead, with the token for
   `codeberg.org` that "A token for a git host" in the README says how to
   give. Someone who made their own chooses "A git repository you made yourself",
   pastes its git URL into "Git URL", and presses "Clone". Or they run the
   commands shown under "Or clone it yourself" in a terminal, and press
   "Check again". Someone with no account on a git host chooses "A bucket or
   a web server", fills in what "Publishing to a static host" in the
   [README](../README.md#publishing-to-a-static-host) says, and presses
   "Set up". Someone with ordinary web hosting chooses "A web server, with
   SFTP", and fills in what
   [Publishing to a web server with SFTP](../README.md#publishing-to-a-web-server-with-sftp)
   says. The scenarios here use GitHub.
2. Each person presses "Create a new identity". Someone who has a key from
   another computer copies the key file into place instead, as the page says,
   and presses "Check again". If their repository is there already, the first
   step asks whose it will be, and they press "Continue" before they copy it.
3. The handle is filled in. Each person changes it or leaves it, types, if they
   like, something "About you", reads what becomes public and that what they do
   after this is published at once, and presses "Save and publish". That
   publishes their profile, and a `.gitignore` that the app made to keep their
   private key out of git. If it cannot be published, as with no network, the
   page says why and has "Publish your profile" to try again. Nobody can post or
   add anyone before it is out.
4. The page now shows their profile. Each person presses "Posts".

**Each sees** "Everything is published", "No posts yet", and "No connections
in your profile yet".

The key file, `me/identity.key`, is the identity. Nobody can recover a lost
one, so each person keeps a copy somewhere safe.

## 2. Phil posts, and Brian follows Phil

1. **Phil** types a title and some text in the box above "Feed" and presses
   "Post". Markdown works: `**bold**` shows as bold. The post appears in
   Phil's feed, and the line over the tabs says there is a
   change not published.
2. **Phil** publishes.
3. **Phil** presses their own name at the top of the page, then "Copy
   connection string" under it, and gives Brian the line it
   copied. It starts with `connection:` and holds Phil's public key,
   location and handle.
4. **Brian** presses "Add" under "Connections", which opens the form on the
   page of connections, opens "More options" and pastes the line into
   "Connection". The
   "Location", "Display name" and "Their public key" boxes fill in. Changing a
   box changes the line too. Scenario 20 adds someone without a line from them.
5. **Brian** checks that the public key shown under the boxes is the one Phil
   gave, and presses "Add and publish", then "Posts". Brian's
   profile now lists Phil, for anyone to see.

**Brian sees** philLapsley under "Connections" and the post in the feed.
**Phil sees** nothing new: following is one way, and Phil is not told.

## 3. Brian responds, and Phil sees it

1. **Brian** presses "Reply" under Phil's post, types a reply, and presses
   "Reply".
2. **Brian** presses "React" under the post, and 👍 in the box that opens. "More
   emoji" there shows every other one.
3. **Brian** publishes.
4. **Phil** presses "Fetch". The reply is not there, because Phil has no
   connection to Brian.
5. **Brian** gives Phil the line from "Copy connection string".
6. **Phil** adds Brian.

**Phil sees** Brian's reply under the post, and 👍1.

## 4. facetcounter-test finds the conversation

1. **Brian** gives facetcounter-test the line from "Copy connection string".
2. **facetcounter-test** presses "Add", opens "More options", pastes it into
   "Connection", types
   "brian" into "Display name", and sees `alias=brian` appear in the line. Then
   facetcounter-test presses "Add and publish".
3. **facetcounter-test** looks at the feed. Nothing is there: Brian's reply
   answers Phil, and facetcounter-test has no connection to Phil. In
   "Connections" there is a ghost and a 1 beside "brian", for the one person
   that the reply and the reaction answer. facetcounter-test presses it, then
   "All ghosts" in the list that opens. The page
   that opens has "philLapsley", the start of Phil's public key and, under
   "Mutual connections", a box for "brian". facetcounter-test presses "Back
   to the feed".
4. **Phil** gives facetcounter-test the line from "Copy connection string".
5. **facetcounter-test** adds Phil, with "phil" as the display name.

**facetcounter-test sees** Phil's post, with
Brian's reply under it and 👍1. The names are "phil" and "brian", the display
names facetcounter-test chose.

## 5. facetcounter-test joins in

1. **facetcounter-test** presses "Reply" under Brian's reply, types an answer,
   and presses "Reply".
2. **facetcounter-test** presses the 👍 on Phil's post. It now says 👍2, and is
   marked as including theirs.
3. **facetcounter-test** publishes, then gives Brian the line from "Copy my
   connection info".
4. **Brian** adds facetcounter-test.
5. **Phil** presses "Fetch".

**Brian sees** facetcounter-test's answer indented under their reply, and 👍2.
**Phil sees** neither the answer nor the second 👍, and still has 👍1. Phil
follows Brian but not facetcounter-test, and you see only what the people you
follow write.

## 6. Phil edits the post

1. **Phil** presses "Edit" under the post, changes the title and the text, and
   presses "Save".
2. **Phil** publishes.
3. **Brian** and **facetcounter-test** press "Fetch".

**Brian and facetcounter-test see** the new title and text, marked "edited". Brian's
reply says "to an earlier version", because it was written before the edit.
Neither has "Edit" under the post: only its author can change it.

## 7. Brian takes back a reaction

1. **Brian** presses their marked 👍 on Phil's post. The count drops to 1,
   and a message says that copies may remain.
2. **Brian** publishes.
3. **Phil** presses "Fetch".

**Phil sees** no 👍 at all. **Brian** still sees 👍1, which is
facetcounter-test's.

## 8. Brian changes their profile

1. **Brian** presses the gear at the top of the page and then "Profile", which
   opens their profile, then presses "Edit", changes "Handle" to "brianK" and
   also changes "About you", and presses "Save and publish". The line over the tabs
   has the new handle.
2. **facetcounter-test** presses "Fetch", then "⋯" beside brian in
   "Connections".
3. **Phil** presses "Fetch", then "⋯" beside brianKantor.

**facetcounter-test and Phil see** "Calls themselves brianK" and the new text.
The names in their own lists stay as they were: "brian", which
facetcounter-test chose, and "brianKantor", Brian's handle when Phil added them.

## 9. Phil removes the post

1. **Phil** presses "Remove" under the post, reads the question, and presses
   "Remove" again.
2. **Phil** publishes.
3. **Brian** and **facetcounter-test** press "Fetch".

**All three see** a placeholder where the post was, with Brian's reply still
under it. **Brian and facetcounter-test** also still see facetcounter-test's
answer. Removing a post removes only what its author wrote.

## 10. Brian removes facetcounter-test

1. **Brian** presses "⋯" beside facetcounter-test in "Connections", then
   "Remove", then "Remove and publish" to confirm. That takes the connection
   out of their public profile. "Remove" in a row of the page of connections
   does the same.
2. **facetcounter-test** presses "Fetch".

**Brian sees** facetcounter-test gone from "Connections", and the answer gone
from the feed. **facetcounter-test sees** the same feed as before: they still
follow Brian, and are not told.

## 11. Phil posts a photo

1. **Phil** types some text in the box above "Feed", presses "Add image" and
   chooses a photo from a phone or a camera. It appears under the text, with
   a box for a description.
2. **Phil** describes the photo and presses "Post". The list of what is not published
   of the page has two new files: the post and an image.
3. **Phil** publishes.
4. **Brian** presses "Fetch".

**Brian sees** the photo under the text, the right way up. The copy Brian has
does not say where or when it was taken, or with what camera.

## 12. Phil posts pictures with no text

1. **Phil** presses "Add image" and chooses a file that is named like a
   picture and is not one. The app says "That is not a JPEG, PNG, GIF or WebP
   image", and "Post" cannot be pressed. Phil presses "Remove image".
2. **Phil** adds a picture over 5 MB. The app says how large it is, and "Post"
   cannot be pressed. Phil presses "Make it smaller", and it can.
3. **Phil** adds two more, then changes their mind about the last one and
   presses "Remove image" beside it.
4. **Phil** describes the two that are left, leaves the text empty, and
   presses "Post". The list of what is not published has the post and two images. The picture Phil
   dropped is not there: it was never saved.
5. **Phil** publishes, and **Brian** presses "Fetch".

**Brian sees** both pictures, in the order Phil added them. A post can have up
to four. "Add image" goes away after the fourth.

## 13. Phil takes a picture out of the post

1. **Phil** presses "Edit" under the post. Each picture is a line in the text,
   such as `![a small square](files/….png)`.
2. **Phil** deletes the second line and presses "Save".
3. **Phil** publishes, and **Brian** presses "Fetch".

**Brian sees** one picture, and "edited". The other picture's file is still in
Phil's repository, because the first version of the post uses it. An edit
cannot add a picture.

## 14. Phil removes the post with the picture

1. **Phil** presses "Remove" under the post, then "Remove" again. The
   list of what is not published has both versions and both images as removed.
2. **Phil** publishes, and **Brian** presses "Fetch".

**Brian sees** nothing where the post was. There is no placeholder, because
nobody had responded. An image that another post of Phil's still used would
have stayed. Copies may remain, and Phil's git history keeps every image ever
published, so the repository does not get smaller.

## 15. Phil mentions a picture on another site

1. **Phil** posts the text `![a cat](https://example.com/cat.png)`.
2. **Phil** publishes, and **Brian** presses "Fetch".

**Phil and Brian see** a link that says "[image: a cat]", and no picture.
Loading it would tell the other site who is reading.

## 16. Brian edits a reply, then removes it

1. **Brian** replies to Phil's photo from scenario 11, then presses "Edit"
   under the reply. There is a box for the text and none for a title. Brian
   changes the text and presses "Save".
2. **Brian** publishes, and **Phil** presses "Fetch". Phil sees the new
   text, marked "edited".
3. **Brian** presses "Remove" under the reply, then "Remove" again.
4. **Brian** publishes, and **Phil** presses "Fetch".

**Phil sees** the photo with no reply under it.

## 17. Brian adds facetcounter-test again, and makes mistakes

1. **Brian** presses "Add", opens "More options", pastes the line from
   facetcounter-test, and changes "Their public key" to Phil's. "Add and publish" refuses: the profile
   there is for a different public key. This is what Brian would see if the
   location were someone else's.
2. **Brian** puts the right key back, and types "philLapsley" into "Display name".
   "Add and publish" refuses: another connection is already called
   philLapsley.
3. **Brian** empties "Display name" and presses "Add and publish".

**Brian sees** facetcounter-test under "Connections", and their answer back in
the feed. Neither mistake changed Brian's profile.

## 18. facetcounter-test reads one person at a time

1. **facetcounter-test** presses "Fetch", then posts something of their own.
   It is first in the feed.
2. **facetcounter-test** presses "React" under Phil's photo, then 🎉. The photo
   moves to the top: the thread with the latest activity is first.
3. **facetcounter-test** presses "brian" in "Connections". Only the thread
   Brian replied in is left, whole, with everyone's part in it.
4. **facetcounter-test** presses "phil" too. The threads that either Brian or
   Phil has a part in show.
5. **facetcounter-test** presses "brian" again, which leaves Phil's, then
   "Show all" above the feed. Pressing "phil" again would do the same.
6. **facetcounter-test** presses "Only mine" beside "Feed". The threads that
   facetcounter-test has a part in are left, and Phil's picture of a cat from
   scenario 15 is not among them. Pressing "Only mine" again shows everything.

**facetcounter-test sees** every thread again. Choosing someone changes only
what facetcounter-test's page shows. Nothing is saved, and reloading the page
shows everything.

## 19. facetcounter-test fetches and publishes at once

1. **Phil** posts something and publishes.
2. **facetcounter-test**, whose post and reaction from scenario 18 are not
   published yet, presses "Fetch and publish", reads the list and the
   warning, and presses "Fetch and publish now".

**facetcounter-test sees** Phil's new post and "Everything is published". The
time after "Fetched" is now.

## 20. Phil finds facetcounter-test by a GitHub username

Phil has followed only Brian so far, and adds facetcounter-test without
getting a line from them.

1. **Phil** presses "Add", types the name of the GitHub account that
   facetcounter-test's repository is in into "GitHub handle", and
   presses "Find". The account is the part before the `/` in an address such as
   `github.com/<account>/facetcounter-test-nntp2`. The whole address
   works there too, and so does a connection line.
2. The three people's repositories are in one account, so the profile of each
   shows. Phil's own says "this is your own repository", and Brian's says that
   Phil already has a connection to them. Neither has a button.
3. Nobody gave Phil a public key this time, so **Phil** asks facetcounter-test
   for it, compares it with the one shown in the profile of facetcounter-test,
   and presses "Add and publish" beside it.

**Phil sees** what facetcounter-test wrote: their post from scenario 18, the 🎉
under the photo, and the answer to Brian that Phil could not see in scenario 5.

## 21. Phil types a wrong address, and troubleshoots

1. **Phil** presses "Add", types the address of facetcounter-test's repository
   with a mistake in its name, and presses "Find". The app says that it could
   not read it.
2. **Phil** presses "Troubleshoot". The app tests one thing at a time, such as
   whether git is installed and whether GitHub can be reached. "Something
   stops a fetch", and what to do is under the tests that failed. "Test again"
   runs them again, for after something was put right.
3. **Phil** presses "Close", then "Clear", which empties the form. Nobody was
   added.
4. **Phil** presses "Fetch", which works as before.

**Phil sees** the same connections and the same feed as before. "Troubleshoot"
is also beside a connection that "Fetch" could not reach. There it opens the page
of connections and tests that one. Everyone's repository
is public and is read with no sign-in, so there is nothing to sign in to here.

## 22. Phil publishes without being asked

1. **Phil** posts something, presses "Publish", ticks "Don't show this again",
   and presses "Publish now".
2. **Phil** posts something else and presses "Publish". It is published at
   once, with no question.
3. **Phil** presses the gear at the top of the page and then "Settings", and ticks "Ask before
   publishing something public, and show what will be published." Then Phil presses
   "Posts".
4. **Phil** posts a third time and presses "Publish". The question is back.
   **Phil** presses "Cancel", and the line over the tabs still says "1 change not
   published".
5. **Phil** publishes, and **Brian** presses "Fetch".

**Brian sees** all three posts. The choice is for Phil on this branch: it does not turn the question off for Phil's real repository.

## 23. Brian changes how the app looks

1. **Brian** presses "Settings" and chooses "Dark" under "Look". The page
   turns dark at once.
2. **Brian** opens "More themes" and chooses "TokyoNight Night" under "Dark
   theme". The page says "Showing now: TokyoNight Night".
3. **Brian** reloads the page. It looks the same.
4. **Brian** chooses "Match the system", then presses "Posts". The
   page is light or dark as the computer is, and uses the theme chosen for that.

**Brian sees** "Everything is published". How the app looks is in Brian's private
memory, which waits for no publish of its own and goes with the next. Phil and facetcounter-test see no change.

## 24. Phil writes to Brian alone

1. **Phil** writes a post, and chooses "Private" under it. Phil's connections
   show, with a box for each, and a warning about what a private post does not
   protect. With no box ticked, it says "Only you can read this."
2. **Phil** ticks "brianKantor" and presses "Post". Over the post it says "You
   sent this to brianKantor."
3. **Phil** presses "Publish". The list is under "Private", with a warning of
   its own, and calls the post "a private item". Phil presses "Publish now".
4. **Brian** and **facetcounter-test** press "Fetch". **Brian** presses "Reply"
   under the post. The box says that the reply is private, for the same people.
   Brian replies and publishes.
5. **Phil** and **facetcounter-test** press "Fetch".

**Brian and Phil see** the post and the reply. Brian's page says "philLapsley
says this is for you."

**facetcounter-test sees** neither, and no placeholder, though they are
connected to both. On GitHub, anyone can see that Phil and Brian each published
something private, and when.

## 25. Brian writes to both, and keeps a note

1. **Brian** opens "Settings", takes the tick out of "Ask before publishing
   something public, and show what will be published.", and goes back to the
   feed.
2. **Brian** writes a private post, ticks both "philLapsley" and
   "facetcounter-test", and presses "Post".
3. **Brian** writes another private post and ticks nobody, then a public one.
4. **Brian** presses "Publish". The question still comes, because it is about
   what is private. Above the two private posts, one line says "Also publishes
   1 public change." Brian presses "Publish now".
5. **facetcounter-test** presses "Fetch", replies to the private post, and
   publishes. **Phil** and **Brian** press "Fetch".
6. **Brian** turns the question about public posts on again.

**Phil and facetcounter-test see** the post for them both, the reply and the
public post. Neither sees Brian's note, nor that it is missing.

**Brian sees** everything. Over the note it says "Only you can read this."

## 26. Brian and Phil change what is private

1. **Brian** adds 👍 to Phil's private post from scenario 24, and publishes.
   The list calls the reaction "a private item" too.
2. **Phil** presses "Fetch", then "Edit" on the post. Under the text it says
   "It stays private, for the same people." Phil changes the text, presses
   "Save" and publishes.
3. **Brian** presses "Fetch", then "Remove" on the note from scenario 25, and
   confirms. The app says that copies may remain. Brian publishes. The list has
   "a private item" as removed, and not what the note said.
4. **facetcounter-test** presses "Fetch".

**Phil sees** "👍1" under the post.

**Brian sees** the new text, marked "edited" and still private, with the 👍.
The note is gone from the feed. Its encrypted file is still in the history of
Brian's repository.

**facetcounter-test sees** no change at all.

An edit cannot add or take away a reader. To change who can read a post, remove
it and write another. Whoever could read the old one may keep it.

## 27. Phil moves to a newer format

Now and then a new version of nntp2 changes the format of the files. This
shows what happens to people who update and to people who have not yet. The
format has not changed so far, so the new version here is a trial: in it,
every text ends with a star, ★.

1. Stop the app. Start it again with the new version for Phil alone, with the
   same branch as before:
   `npm run sim -- --branch try-1 --newer philLapsley`.
2. **Phil** looks at the feed. Everyone's posts are there, and each ends with
   ★. The line over the tabs still says "Everything is published": older posts are only shown
   in the new way, and no file has changed. Brian's and facetcounter-test's
   pages are as they were.
3. **Phil** opens their profile. "Your content can move to the newest format"
   says what changed and how many files are older. Phil presses "Upgrade".
   The offer goes, and the list of what is not published has Phil's profile, posts and
   replies as changed.
4. **Phil** publishes.
5. **Brian** and **facetcounter-test** press "Fetch".

**Phil sees** the same posts as before, and none that was not edited says
"edited".

**Brian and facetcounter-test see**, beside Phil in "Connections", "They
publish with a newer version of nntp2. Update nntp2 to read everything they
publish." Phil's posts are gone from their feeds. What they wrote under one is
still there, under a placeholder.

6. Now everyone updates. Stop the app and start it with
   `npm run sim -- --branch try-1 --newer me --newer brianKantor --newer philLapsley`.

**Brian and facetcounter-test see** Phil's posts again, with everything that
was under them, and no warning. Brian sees the private post from scenario 24
again too, and facetcounter-test still does not. They did not have to upgrade
their own content for this. Their profiles offer it, and they can do it whenever
they like.

## 28. facetcounter-test finds out whom Phil answers

1. **facetcounter-test** presses "⋯" beside "brian" in "Connections", then
   "Remove", then "Remove and publish", and then "Fetch".
   facetcounter-test now follows only Phil, and Phil still follows Brian.
2. **Brian** posts "lunch on Friday?" and publishes.
3. **Phil** presses "Fetch", replies to it, and publishes.
4. **facetcounter-test** presses "Fetch". Phil's reply is not in the feed,
   because it answers someone facetcounter-test does not follow. There is a
   ghost and a 1 beside Phil's name.
5. **facetcounter-test** presses the ghost, then "All ghosts". A page opens, "People phil answers
   or follows that you do not".
6. **facetcounter-test** presses "Show phil's answers", then "Preview their
   posts". The app says who can see that the posts are read.
   facetcounter-test ticks "Don't show this again", so that it does not ask
   before each read after this one, and presses "Read them".
7. **facetcounter-test** presses "Posts", then "Fetch".

**facetcounter-test sees**, on the page, "brianKantor" and, under "Mutual
connections", a box for "phil", Phil's reply under a placeholder, and Brian's posts once they are read. None of
it is in the feed. After the last fetch the ghost by Phil's name still has its 1,
because that fetch brought nothing from Phil. The next one that does starts the
number again.

## 29. facetcounter-test checks a post for ghosts

1. **Phil** posts "who likes soup?" and publishes.
2. **Brian** presses "Fetch", replies to it, and publishes.
3. **facetcounter-test** presses "Fetch". The post is there, and Brian's reply
   is not.
4. **facetcounter-test** presses "Check for ghosts" under the
   post. The button says how many of the people Phil follows have been read.

**facetcounter-test sees** Brian's reply under the post, in the colour of a
ghost, by "brianKantor, as phil follows them". "Hide ghosts" takes it out
again.

## 30. Brian tests the people they read

1. **Brian** presses "Connections", above the connections. A table has a row for
   Phil and one for facetcounter-test, each with its address and when it was
   last fetched.
2. **Brian** presses "Test all". One row after the other says "Testing…", and
   then how it came out.
3. **Brian** presses "Checks" in Phil's row, which shows each thing that was
   tested.

**Brian sees** "Nothing stops a fetch." in both rows, and "yes" at every check
of Phil's. If something were wrong, that row would say "Something stops a
fetch.", with what to do under it, and the other would be as it is.

## 31. Phil and Brian send each other messages

1. **Phil** presses "Messages", the tab beside "Votes". At the left it says
   "No messages yet." Under "New message", Phil ticks "brianKantor", writes
   "soup on Friday?" and presses "Send".
2. The app opens the group "brianKantor", and the box at the foot of the left
   column says "This starts a group with brianKantor." Beside the message it
   says "Not published yet".
3. **Phil** publishes. The list calls the message "a private item", and does not
   say what is in it or whom it is for.
4. **Brian** presses "Fetch". The message is not in the feed. Brian presses
   "Messages", then "philLapsley", and writes "I will bring ". Brian presses 🙂,
   before "Send", searches for "bread" and chooses 🍞, which goes in the box at
   the cursor, and presses "Send". It is the first message that Brian writes in
   this group, so the app
   asks, and says what a message does not protect and what everyone in a group
   learns. Brian presses "Send" in the question, and publishes.
5. **Phil** and **facetcounter-test** press "Fetch".

**Phil and Brian see** both messages, in the same order.

**facetcounter-test sees** no message and no change in the feed, though they
follow Phil.

## 32. Phil starts a group of three

1. **Brian** removes facetcounter-test from their connections. Neither now follows the other,
   and Phil follows both.
2. **Phil** presses "Messages", then "New message", ticks "brianKantor" and
   "facetcounter-test", sends "soup for three?" and publishes. This is another
   group, and the chat with Brian is not in it.
3. **Brian** presses "Fetch", opens the group, answers "bread for three" and
   publishes. The app asks again before Brian's first message, as this is another
   group, and so it does for facetcounter-test below. Brian's page calls facetcounter-test "facetcounter-test (as
   philLapsley follows them)", because Phil's profile has that name for them.
4. **facetcounter-test** presses "Fetch", opens the group, answers "I have
   spoons" and publishes.
5. **Brian** and **Phil** press "Fetch".
6. **facetcounter-test** presses "Stop reading". The app says what that does
   and that the others are not told. facetcounter-test presses "Stop reading"
   again.
7. **Brian** sends "and salt" and publishes. **facetcounter-test** presses
   "Fetch", then "Read it again", then "Fetch" once more.

**All three see** the three messages in the same order, though Brian and
facetcounter-test do not follow each other. Brian's posts are still not in the
feed of facetcounter-test. Beside Brian's name in the group is "Add
connection".

**facetcounter-test sees** no messages while the group is under "Not reading",
and then all four.

## 33. Phil discards what they did not publish

1. **Phil** goes back to the feed, posts "never mind this", edits "who likes
   soup?" and saves it, and presses "Remove" under the post with the photo. The
   question says "Copies may remain.", because that post is published. Under a
   post that was never published it would say that nobody has it. Phil presses
   "Remove" again, and publishes nothing.
2. **Phil** presses the number of changes not published, over the tabs, then
   "Discard all". The app lists each change with what becomes of it: the new
   post and the edit are deleted, and what was removed comes back. It says
   that this cannot be undone.
3. **Phil** presses "Discard all" in the question.

**Phil sees** the feed as it was before, with the photo and without the new
post, and "Everything is published". Nobody else sees any of this.

## 34. Brian publishes everything at once

1. **Phil** posts "who has butter?" and publishes. **Brian** presses "Fetch".
2. **Brian** opens "Settings" and chooses "At once" under "When to publish".
   The app says that everything is published from now on without asking, and
   that anyone can see the time of each thing Brian does. Brian presses "Publish
   at once from now on". The two boxes that start "Ask before publishing" go. In
   their place come "Never fetch on a timer", with no tick, and how often the app
   fetches by itself: each minute while Brian uses it, and each 10 minutes when they
   have not touched it. A tick there takes the two lengths of time away. Leave it out.
3. **Brian** goes back to the feed. "Publish what you write at once", in the
   line over the tabs, is ticked, and the line has no "Publish". That box is the same choice,
   and ticking it asks the same question.
4. **Brian** replies "I have butter" to Phil's post, and presses nothing else. No
   question comes. The box at the foot of the left column says "Publishing…",
   then "Published.", and then that it fetched.
5. **Phil** presses "Fetch".
6. **Brian** opens "Settings" again and chooses "When I press Publish". Nothing
   is asked. The box over the tabs has no tick, and "Publish" is there
   again when something waits. The box at the foot of the left column says
   "Published your choice, for your other computers. Nothing that you wrote went
   with it."

**Phil sees** Brian's reply. With no network, Brian's reply would be saved, the
line over the tabs would say "Saved, and not published yet" and why, and the next thing that
Brian does would send both.

## 35. Phil moves to another place

Only by hand: `npm run walkthrough` does not run this one. nntp2 refuses to move
while it publishes to a branch, so it needs the real repositories of Phil and
Brian, with `npm run sim` and no `--branch`. What you do here stays public.

This moves Phil from GitHub to a place of another kind, a folder that a web
server gives out, and back.

1. Make a folder that a public web server gives out, as "Publishing to a static
   host" in the README says, and note the address it is served at.
2. **Phil** presses the gear, then "Publishing and hosting", then "Move to another place". Under "Where
   should your posts be kept?" the answers are those of the first step, with
   no "GitHub". Phil chooses "A bucket or a web server", gives the address
   with `files+https://` in front, chooses "A folder on this computer", gives
   the folder, and presses "Move and publish". The page shows both addresses,
   and "brianKantor" under "Still reading you at the old place".
3. **Phil** posts "soup at my new place" and publishes. The question names both
   places.
4. **Brian** presses "Fetch", and sees the post. Over the feed is
   "philLapsley has moved, and will stop publishing where you read them.", and
   "!" is beside philLapsley under "Connections".
5. **Brian** presses "!", which opens the page of connections at philLapsley,
   with the new address, and presses "Read them there". The "!" and the line over
   the feed go. The name that Brian gave Phil stays.
6. **Phil** presses "Fetch". The list under "Where you publish" is empty. Phil presses
   "Stop publishing to the old place", posts "only here now" and publishes.
7. **Brian** presses "Fetch".

**Brian sees** "only here now". The repository on GitHub does not have it, and
Phil's page said to leave it as it is, and that a web server may cost money.

To put Phil back, **Phil** presses "Move to another place", chooses "GitHub",
keeps the name of the repository Phil had, and presses "Move and publish". It
holds only what Phil published before, so the move takes it. Brian fetches and
follows as in steps 4 and 5, and Phil finishes.

## 36. facetcounter-test sees Phil's answer to Brian in its thread

facetcounter-test still follows only Phil, and Phil follows Brian.
`npm run walkthrough` runs this one straight after 34.

1. **Phil** posts "which newsreader do you use?" and publishes.
2. **Brian** presses "Fetch", replies "tin, since forever", and publishes.
3. **Phil** presses "Fetch", replies to Brian's reply "I tried that one, and it
   lost my settings", and publishes.
4. **facetcounter-test** presses "Fetch". Under Phil's post is "Earlier replies
   may be missing.", then "A reply by someone you do not follow: brianKantor, as
   phil follows them", and Phil's answer under that. Brian's reply is not there.
   The ghost beside Phil's name has a 1.
5. **facetcounter-test** presses "Look for it" beside it.

**facetcounter-test sees** Brian's reply in its place, in the colour of a ghost,
by "brianKantor, as phil follows them", with Phil's answer under it, and "The
reply was found, and is in its place." "Hide ghosts" under the
post takes it out, and the stand-in is back.

## 37. Phil says how well they know Brian

Phil and Brian follow each other. facetcounter-test still follows only Phil.
`npm run walkthrough` runs this one straight after 36.

1. **Phil** presses "⋯" beside "brianKantor" in "Connections". The dialog says
   since when Phil has followed Brian and Brian has followed Phil, and how often
   each answered the other.
2. **Phil** chooses "I know them well" under "How well you know them", reads
   that anyone can read it, Brian too, and presses "Save and publish", then
   "Close".
3. **facetcounter-test** presses "Fetch", then the ghost beside "phil" and
   "All ghosts".

**facetcounter-test sees**, on the page of people Phil answers or follows, a
box for "phil" with "Connected since" and the day, and "phil knows them well." That is what Phil said, and facetcounter-test does not follow Brian.

## 38. Brian acknowledges Phil's post, and Phil confirms it

Brian and Phil follow each other, and facetcounter-test follows only Phil.
`npm run walkthrough` runs this one straight after 37.

1. **Phil** posts "please read the house rules" and publishes.
2. **Brian** presses "Fetch". Nothing under the post says that anyone
   acknowledged it: reading it does not. Brian presses "Acknowledge" under it.
   The app says first that everyone who follows Brian can see this,
   and that Phil would keep a signed copy. Brian presses "Acknowledge" in it,
   sees "You acknowledged this", and publishes.
3. **Phil** presses "Fetch", sees "Acknowledged by brianKantor" under the post,
   presses "Confirm brianKantor", and publishes. The line now says
   "Acknowledged by brianKantor, confirmed".
4. **Brian** presses "Fetch".
5. **facetcounter-test** presses "Fetch", then adds Brian again, as in scenario
   4, with Brian's line from now, and presses "Fetch".

**Brian sees** "You acknowledged this, and philLapsley confirmed".
**facetcounter-test sees**, before adding Brian, the acknowledgement with ",
confirmed", from the copy in Phil's confirmation, under the start of Brian's key.
After adding Brian, it says "Acknowledged by brian, confirmed".

## 39. Phil starts a vote among three

Phil follows Brian and facetcounter-test, and both follow Phil.
facetcounter-test follows Brian since 38, and Brian does not follow
facetcounter-test. `npm run walkthrough` runs this one straight after 38.

1. **Everyone** presses "Votes", the tab beside "Posts". **Phil** presses
   "Start a vote", asks "Where do we meet next?" with the options "The
   library" and "The park", ticks "brianKantor" and "facetcounter-test", sets
   "Voting closes" to tomorrow, presses "Start the vote" and publishes.
2. **Brian** presses "Fetch". Above the votes is "A vote waits for you: Where
   do we meet next?". Brian chooses "2. The park", reads beside "Vote" that a vote
   is for good, presses "Vote" and publishes.
3. **facetcounter-test** presses "Fetch", chooses "2. The park", presses "Vote"
   and publishes.
4. **Brian** presses "Fetch". The question has facetcounter-test's vote, by the start
   of their key, though Brian does not follow them: a fetch reads the voters of
   a vote that names you.
5. **Phil** presses "Fetch", chooses "1. The library" and presses "Vote".
   Everyone has voted, so voting is over. Phil presses "Sign this result",
   reads 'Option 2, "The park" wins. 3 of 3 voted.' and the votes in the dialog,
   presses "Sign" and publishes.
6. **Brian** presses "Fetch", then "Sign this result" and "Sign", and publishes.
7. **Brian** deletes their vote from `me/` by hand, and publishes.
8. **Phil** and **facetcounter-test** press "Fetch".

**All three see** 'Option 2, "The park" won. 3 of 3 voted. Final, signed by 2
of 3.' The result stands after Brian deleted their vote: the results hold its
proof. Phil's own question has no "Edit", and nobody's has a "Vote" any more.

## 40. Brian marks Phil's post as trustworthy

Brian and Phil follow each other, and facetcounter-test follows both since 38.
`npm run walkthrough` runs this one straight after 39.

1. **Phil** posts "the bridge is closed on Sunday" and publishes.
2. **Brian** presses "Fetch", then "Mark as trustworthy" beside "Reply". The box
   says that this says that Brian believes it, that everyone who follows Brian
   can see it, and that the mark stays with this text if Phil edits the post.
   Brian presses "Mark as trustworthy" in it, sees "You marked this as
   trustworthy", and publishes.
3. **facetcounter-test** presses "Fetch", and sees "brian marked this as
   trustworthy" under the post.
4. **Phil** edits the post to "the bridge is closed on Monday" and publishes.
5. **facetcounter-test** and **Brian** press "Fetch". The line is now "brian marked
   a different version of this as trustworthy".
6. **Brian** presses "Mark this version as trustworthy", then "Mark as
   trustworthy", then "Take back your mark", and reads that it was removed.

**facetcounter-test sees** that Brian believed the first text, and never that
Brian believed the second.

## 41. Brian and Phil write tags

Brian and Phil follow each other, and facetcounter-test follows both since 38.
`npm run walkthrough` runs this one straight after 40.

1. **Brian** posts "Crusty outside, soft inside #bread", then "what is everyone baking?",
   and publishes. In the first, `#bread` is a link.
2. **Phil** presses "Fetch", replies "mostly #Sourdough, and #123 of them" to the
   second, and publishes. `#Sourdough` is a link, and `#123` is not.
3. **facetcounter-test** presses "Fetch", then `#bread` in Brian's post. The page
   of the tag opens, with "#bread" at its top and that thread alone.
4. **facetcounter-test** presses "Posts", then `#Sourdough` in Phil's reply. The
   page is headed "#sourdough", and has Brian's second post with the reply under
   it, although only the reply has the tag.
5. **facetcounter-test** changes the end of the address to `#/tag/croissant`, and
   reads "Nothing you read has this tag."

**facetcounter-test sees** what Brian and Phil wrote under each tag, and only
that.

## 42. Phil posts in the photos

Brian and Phil follow each other, and facetcounter-test follows both since 38.
`npm run walkthrough` runs this one straight after 41.

1. **Phil** presses the tab "Photo feed", then "Choose a photo", and chooses
   a picture that is not square. It shows under a square, with the rest dimmed.
2. **Phil** drags the picture, picks "Sepia", writes "Out of the oven #bread"
   as the caption, and presses "Post". The photo is under the box, square and
   brown. It is not under "Posts". Phil publishes.
3. **Brian** presses "Fetch", then "Photo feed", and sees Phil's photo. Brian
   presses "Heart", which becomes "❤️1", and publishes.
4. **Phil** presses "Fetch", and the photo has "❤️1".
5. **facetcounter-test** presses "Fetch", then "Photo feed", and sees the photo
   with its heart. They press `#bread` in the caption, and read "Photos tagged
   #bread" over that photo alone.

**facetcounter-test sees** Phil's photo and Brian's heart, in a page of their
own, and nothing of them among the posts.

## 53. facetcounter-test looks through the tags

`npm run walkthrough` runs this one straight after 42. It needs the tags of 41
and the photo of 42.

1. **facetcounter-test** presses "Tags", beside the search box. The page "Tags"
   has a row for `#bread` with "1 thread, 1 photo, 2 people", and under it one
   for `#sourdough` with "1 thread, 1 person".
2. **facetcounter-test** presses `#bread`, and is on the page of that tag, with
   Brian's post, and under it one line for Phil's photo.
3. **facetcounter-test** presses "All tags" there, and is back at the list.
4. **facetcounter-test** presses `#bread` again, then "Out of the oven #bread" in
   the line of the photo, and sees the photo among the photos.

**facetcounter-test sees** which tags Brian and Phil use, and how much.

## 43. facetcounter-test searches

Brian and Phil follow each other, and facetcounter-test follows both since 38.
`npm run walkthrough` runs this one straight after 53.

1. **Phil** presses "Posts", posts "The dough stays in the cold." with the title
   "Proving overnight", and publishes.
2. **Brian** presses "Fetch", then "Posts", replies "I am proving mine for a day"
   to it, and publishes.
3. **facetcounter-test** presses "Fetch", then "Posts", then the slash key, and types
   "prov" in the box at the top. As they type, the page shows "2 found": Brian's
   reply, then Phil's post, with "proving" marked in the reply.
4. **facetcounter-test** adds `"proving overnight"` after "prov". Phil's post is
   left alone.
5. **facetcounter-test** presses "Proving overnight". The thread opens among the
   posts, with a line at the left of Phil's post, and Brian's reply under it.
6. **facetcounter-test** goes back, and clears the box. The feed is there again.

**facetcounter-test sees** what Phil and Brian wrote by its words, and nobody
learns that they searched.

## 44. Brian links to Phil's post

Brian and Phil follow each other, and facetcounter-test follows both since 38.
`npm run walkthrough` runs this one straight after 43.

1. **Phil** presses "Posts", posts "Leave it in the cold for a night." with the title
   "My loaf, step by step", and publishes.
2. **Brian** presses "Fetch", then "Posts", writes "Phil explains it better than I
   can:" in the box for a post, and starts a new line. There Brian types `[[`. A
   finder opens, with the cursor in it. "Link to an item" under the box opens it
   too.
3. **Brian** types "step by" in the finder, sees Phil's post, and presses it. The
   link is in the box in place of the `[[`, in a paragraph of its own. Brian
   presses "Post" and publishes.
4. **facetcounter-test** presses "Fetch". Under Brian's words is a card: "A post
   by phil", its title and its first words. facetcounter-test presses it, and
   Phil's thread opens.
5. **facetcounter-test** presses "⋯" beside "phil", then "Remove", then "Remove
   and publish". The card now says "An item by someone you do not read", and
   the start of Phil's key.
6. **facetcounter-test** presses "Try to fetch" in it. The app says first that
   Phil's host can see that someone at this address asked for the post, and
   that nothing is kept. facetcounter-test presses "Fetch".

**facetcounter-test sees** Phil's post in the card, in the colour of a ghost,
and "The item was found." It is not in the feed, and the card opens nothing.

## 45. Phil offers a tin and a lesson

Brian and Phil follow each other. facetcounter-test removed Phil in 44, so they
add Phil again first. `npm run walkthrough` runs this one straight after 44.

1. **facetcounter-test** adds Phil as a connection again.
2. **Phil** presses the tab "Offers", chooses "Lend", writes "A bread tin,
   two pound" as the title, and presses "Offer". The offer is under the box,
   with "Available". It is not under "Posts". Phil publishes.
3. **Brian** presses "Fetch", then "Offers", and sees the tin. Brian presses
   "Message philLapsley". Their chat opens, with a link to the tin in the box.
   Brian adds "may I have it on Sunday?" under it, presses "Send", and publishes.
4. **Phil** presses "Fetch", then "Messages", and reads it in the chat with
   Brian, under a card of the tin. Phil presses "Offers", turns "Available" off under the tin, and
   publishes.
5. **facetcounter-test** presses "Fetch", then "Offers", and sees the tin with
   "Not available", and nothing of the message.
6. **Phil** chooses "Teach", writes "Shaping a loaf" as the title, presses
   "Offer", and publishes.
7. **Brian** presses "Fetch", then "Offers", then "Interested" under the
   lesson, and publishes.

**Phil sees**, after "Fetch", "1 interested: brianKantor" under the lesson.

## 46. Phil plans a bake sale

facetcounter-test follows Brian and Phil, and Brian and Phil follow each other,
as 45 leaves them.

1. **Phil** presses the tab "Events", writes "Bake sale" as the title,
   chooses a Saturday at ten under "Starts", and presses "Publish event". The
   event is under the box, with its day and time. It is not under "Posts". Phil
   publishes.
2. **Brian** presses "Fetch", then "Events", then "Yes" under the bake sale,
   and publishes.
3. **facetcounter-test** presses "Fetch", then "Events", then "Maybe", and
   publishes.
4. **Phil** presses "Fetch", then "Events", and sees "Yes: brianKantor."
5. **Brian** presses "No". "No" is pressed now, and "Yes" is not. Brian
   publishes. Phil presses "Fetch", and sees Brian under "No" only.
6. **Phil** presses "Cancel event", reads what it says, and presses "Cancel
   event" there. The event says "Cancelled", and its title is struck through.
   Phil publishes.

**facetcounter-test sees**, after "Fetch", the bake sale with "Cancelled", with
Brian's answer still there, and can press none of the three buttons.

## 47. Phil attaches two events to the lesson

Everyone follows whom they do in 46. Phil's offer to teach "Shaping a loaf" is
the one from 45, and has no events yet. An event attached to an offer connects it
with a real opportunity to learn: here, two Saturdays. The card of the offer
calls them dates.

1. **Phil** presses the tab "Offers", then "Add a date" under the lesson,
   chooses a Saturday at ten under "Starts", and presses "Publish date". Phil
   does the same for the Saturday before it. Both are under "Dates", the
   soonest first. Phil publishes.
2. **Brian** presses "Fetch", then "Offers", and sees both events. Brian presses
   "Yes" on the first and "Maybe" on the second, and publishes.
3. **Brian** presses "Events", and sees both there, each with "Part of
   “Shaping a loaf”" over it. Neither is under "Posts".
4. **Phil** presses "Fetch", then "Cancel" on the second event, reads what it
   says, and presses "Cancel event" there. Phil publishes.

**facetcounter-test sees**, after "Fetch" and "Offers", the first event with
Brian under "Yes", and the second with "Cancelled".

## 48. Brian gives a group a title

Brian and Phil follow each other and have a chat, as 45 leaves them.

1. **Brian** presses "Messages" and opens the chat with Phil. Its heading is
   "philLapsley". Brian presses the heading, and a box is in its place. Brian
   presses Escape, and the heading is back.
2. **Brian** presses the heading again, writes "Bike trip", and presses Return.
   The heading is "Bike trip", with "philLapsley" on a line under it. The last
   line of the messages is "You changed the group's title to: Bike trip", with
   "Not published yet". Brian publishes.
3. **Phil** presses "Fetch", then "Messages".

**Phil sees** "Bike trip" in the list of groups, with "brianKantor" under it. In
the group, "Bike trip" is the heading, and the last line of the messages is
"brianKantor changed the group's title to: Bike trip".

4. **Brian** presses "Remove" under the line, and "Remove" again, and publishes.

**Phil sees**, after "Fetch", the group under "brianKantor" again, and no line
about a title.

## 49. Phil sends Brian a picture

Brian and Phil follow each other, and facetcounter-test follows both.

1. **Phil** presses "Posts", then "Add image", and chooses a picture of several
   megabytes. Phil describes it, chooses "Private" and ticks "brianKantor".
   Beside the picture it says that an image over 500 KB is made smaller in a
   private post, and the warning says that anyone can see that an image is there.
2. **Phil** writes a few words and presses "Post". The picture shows in the post.
   The list of what is not published has "a private item" and "a private file",
   and neither the words nor the description. Phil publishes.
3. **Brian** and **facetcounter-test** press "Fetch".
4. **Phil** presses "Edit" on the post, changes the words and leaves the line of the picture,
   and presses "Save". The list has one more private item, and no file. Phil publishes, and **Brian**
   presses "Fetch".

**Brian sees** the post with its picture, before the edit and after it. The
picture is at most 500 KB, and is smaller than the one that Phil chose.

**facetcounter-test sees** no post and no picture. The encrypted file is in their
copy of Phil's repository, and the app does not open it for them, even when they
know its name and the post it is in.

## 55. Brian links to a post and a private post in a chat

Brian and Phil follow each other, facetcounter-test follows both, and the three have
a group, as 32 leaves them. `npm run walkthrough` runs this one straight after 49.

1. **Brian** presses "Posts", and posts "Sourdough for beginners". Then they post "The key
   is under the mat", with "Private" chosen and "philLapsley" ticked.
2. **Brian** presses "Messages", opens the group of the three, writes "two things to
   read:" and starts a new line. They type `[[` and then "sourdough" in the finder, and
   press their post. On a new line they do the same with "under the mat". The finder lists
   that one with "Private", and the words of the link are "A private post by brianKantor".
3. **Brian** presses "Send". Both links show as cards, the second with "Private". The
   foot of the left column says that facetcounter-test cannot open everything that
   this links to. Brian publishes.
4. **Phil** and **facetcounter-test** press "Fetch", then "Messages", and open the group.

**Phil sees** both cards. Pressing the second opens the private post.

**facetcounter-test sees** the card of the first post, and "A private item by brian" in the
place of the second, with nothing that is in it.

## 50. facetcounter-test invites Brian and Phil

facetcounter-test follows Brian and Phil, and the three have a group, as 32
leaves them.

1. **Brian** and **Phil** each add facetcounter-test as a connection, and remove
   each other. **facetcounter-test** presses "Fetch".
2. **facetcounter-test** presses "Messages", opens the group of the three, and
   presses "New event". The page of events opens with "Private" chosen and both of
   them ticked. The box says what everyone invited learns.
3. **facetcounter-test** writes "A loaf for three" as the title, chooses a
   Saturday at ten under "Starts", and presses "Publish event". The event says
   "Private", and "No answer yet" with both names. The list of what is not
   published has "a private item", and not the title. facetcounter-test publishes.
4. **Brian** and **Phil** press "Fetch", then "Events". Each sees the event, and
   that everyone invited sees their answer. Brian presses "Yes" and Phil presses
   "Maybe", and both publish.
5. **All three** press "Fetch". Each sees both answers, though Brian and Phil do
   not follow each other. Brian's page calls Phil "(as facetcounter-test follows
   them)".
6. **facetcounter-test** presses "Cancel event", and "Cancel event" again, and
   publishes. Brian and Phil press "Fetch".

**Brian and Phil see** the event with "Cancelled", with both answers still there,
and no post of each other's in the feed.

## 52. facetcounter-test sees where something is new

facetcounter-test follows Brian, and has fetched from them before, as 47 leaves
them.

1. **facetcounter-test** presses "Connections" above the connections, and then
   each tab, with "Photo feed" last. No tab has a dot now.
2. **Brian** presses "Posts", posts "The oven is free on Friday." and publishes.
3. **facetcounter-test** presses "Fetch". A dot is after "Posts", and on no other
   tab. The title of the browser's tab is "(1) nntp2": it counts the tabs with a dot,
   for when the app is in the background.
4. **facetcounter-test** presses "Posts", reads Brian's post, and presses
   "Photo feed". The dot is gone, and the title is "nntp2" again.
5. **facetcounter-test** loads the page again, and presses "Fetch". There is still
   no dot: the fetch brought nothing.
6. **facetcounter-test** opens "Settings". Under "Alerts" is "Alert me when a
   message, a reply or an invitation arrives while the app is in the background",
   with no tick. Leave it so: a tick has the browser ask whether the page may
   show alerts, and the walkthrough cannot answer that.

**facetcounter-test sees** which tab has something new without opening each, and
how many there are from the title of the tab.

## 54. facetcounter-test sets nntp2 up again

What nntp2 remembers about someone is in their repository, in a file that only
they can open. facetcounter-test needs a group, as 32 leaves them one.

1. **facetcounter-test** presses "Settings", chooses "Light" under "Look", opens
   "More themes", and chooses "Zenbones" under "Light theme". The line over the
   tabs still says "Everything is published".
2. **facetcounter-test** presses "Messages", opens the group, and presses "Stop
   reading", twice.
3. **facetcounter-test** posts something and publishes it.
4. **facetcounter-test** starts nntp2 a second time, with their key and nothing
   else, in a terminal. Take the path of the key from `identity.keyFile` in
   `nntp2-experiments/try-1/me/local.json`, and a directory that is not there yet:

   ```
   cd ~/nntp2
   AGAIN=$(mktemp -d)
   NNTP2_BRANCH=try-1 NNTP2_KEY_FILE=<key file> NNTP2_ME_DIR=$AGAIN/me \
     NNTP2_CONNECTIONS_DIR=$AGAIN/connections NNTP2_GHOSTS_DIR=$AGAIN/ghosts \
     NNTP2_MEMBERS_DIR=$AGAIN/members NNTP2_HOSTING_DIR=$AGAIN/hosting PORT=4020 npm start
   ```

5. **facetcounter-test** opens http://localhost:4020, chooses "A git repository
   you made yourself", pastes the address of their repository into "Git URL",
   and presses "Clone". Then they press "Fetch", and "Messages".

**facetcounter-test sees** the post, in the theme they chose, and the group under
"Not reading". Nothing was in this page's browser before: it all came from the
repository and the key.

## 57. Phil sees every bucket for guests

Phil has no account at Amazon here, so this asks no host. What a test that works shows
needs a bucket of your own.

1. **Phil** opens "Publishing and hosting" under the gear, and the tab "Content hosting for
   guests", which says that most people will never need it. They press "Host guests
   at Amazon S3", and then "Show me the commands instead". They give the bucket
   `phils-guests` and the region `eu-west-1`, choose "List the guests", and press "Show
   the commands", then "Other commands" and "Back".
2. **Phil** presses "Host guests at Amazon S3" again, and does the same for the bucket
   `club-archive` in `us-east-1`.
3. **Phil** reloads the page, opens the tab again, and opens `phils-guests`.
4. **Phil** presses "Test" beside `phils-guests`, and then "Test" beside `club-archive`.
5. **Phil** presses "Cancel", and "Forget this bucket" under `phils-guests`, then "Forget
   the bucket". They open `club-archive`, and forget it in the same way.

**Phil sees** both buckets in the list, each "not tested", before anything is asked. Each
"Test" opens two boxes for a key, and the first pair closes when the second opens. A
bucket that Phil forgets goes from the list, and with none left the tab says again that
most people will never need it.

## From the command line

Everything above that is not only about the app's own page, such as its look,
can be done without the app. Run each command with
`node src/cli.ts`, as the user that the [README](../README.md#simulating-several-users)
says how to choose.

| In the app | Command |
|------------|---------|
| "Make my repository" | `repository create <handle>-nntp2`, with `--host codeberg.org` under "Codeberg" |
| "Clone" | `repository init <git-url>`, with `--push <git-url>` if you push to another address |
| "Set up", under "A bucket or a web server" | `repository init <files+https-url> --directory <path>`, or `--endpoint <url> --region <r> --bucket <b>` |
| "Set up", under "A web server, with SFTP" | `repository init <files+https-url> --host <h> --user <u> --folder <path>`, with `--port <n>` if it is not 22 |
| "Test", under "Where you publish" | `repository test` |
| "Continue", when the repository holds an identity | `repository create <handle>-nntp2 --yes` |
| "Create a new identity" | `identity create` |
| "Save and publish" | `identity set --handle <h> --bio <text>` |
| "Publish your profile", and "Try again" over the feed | `repository publish --only profile` |
| "Post", with "Add image" | `post create --title <t> -m <text> --image <file> --alt <description>` |
| "Post", with "Private" | `post create --to <connection> -m <text>`, or `--private` for only you, with `--image <file> --alt <description>` for each image |
| "Reply" | `reply create <ref> -m <text>` |
| A reaction, and taking it back | `reaction create <ref> <emoji>`, `reaction remove <ref> <emoji>` |
| "Acknowledge", "Confirm", and "Take back" | `acknowledgement create <ref>`, the same with the acknowledgement's key, `acknowledgement remove <ref>` |
| "Mark as trustworthy", and "Take back your mark" | `trustmark create <ref>`, `trustmark remove <ref>` |
| "Start the vote" | `motion create --title <question> --option <o> --voter <who> --closes <time>`, with `--option` and `--voter` once for each |
| The votes | `motion list` |
| "Vote" | `vote create <motion> --choice <n>`, or `--choice abstain` |
| "Fetch the votes" | `motion pull <motion>` |
| "Sign this result" | `result create <motion>` |
| "Publish event" | `event create --title <title> --when <time>`, and with "Private" `--with <connection>` once for each |
| "Yes", "Maybe" and "No" | `answer create <event> <yes, maybe or no>` |
| "Cancel event" | `event cancel <event>` |
| "Edit" | `item edit <content> --title <t> -m <text>` |
| "Remove" | `item remove <content>` |
| "Remove", in the list of what stops a publish | `item remove <content>/<version>`, or `file remove <name>` for an image or a private file |
| "Find", in "Add connection" | `connection find <GitHub username or address>` |
| "Add and publish" | `connection create <location> --alias <display name> --key <public key> --trust <1-5>` |
| "Save and publish", under "How well you know them" | `connection edit <name> --trust <1-5, or none>` |
| "⋯" beside a connection | `connection show <name>` |
| "Remove", for a connection | `connection remove <name>` |
| "Fetch" | `connection pull`, then `group pull` |
| "Troubleshoot", and "Test" on the page of connections | `connection troubleshoot <name or address>` |
| "Publish" | `repository publish` |
| "Discard all" | `repository discard` |
| "When to publish", on the Settings page | `repository set --publish at-once`, or `on-demand`, which then publishes the private memory as `repository publish --only memory` does |
| "Largest image in a private post", on the Settings page | `repository set --private-image-bytes <n>` |
| "Move and publish", in "Publishing and hosting" | `repository move <git-url>`, with `--push <git-url>` if you push to another address, or `<files+https-url>` with the options of `repository init`, or `--name <repository>` for GitHub |
| "Stop publishing to the old place" | `repository move --finish` |
| "Read them there" | `connection move <name>` |
| "Try there", and "Their address changed" | `connection move <name> <address>` |
| "Upgrade", on the profile page when the format has changed | `repository upgrade` |
| Your profile page | `identity show` |
| "Copy connection string" | `identity show`, which has the public key and the address that someone gives to `connection create` |
| The feed | `feed show` |
| The page of a tag | `feed show --tag <tag>` |
| "Tags" | `tag list` |
| The search box | `feed search <words>`, with `--kind <kind>` and `--by <name>` |
| "Post", on the page of photos | `photo create --image <file> --alt <description> -m <caption>`, with a picture that is square already |
| The page of photos, and with a tag | `feed show --photos`, and `feed show --photos --tag <tag>` |
| "Offer" | `offer create <kind> --title <title> -m <text>`, with `--image <file> --alt <description>` for each image and `--until <time>` for a last day |
| "Available", on your own offer | `offer edit <ref> --available yes` or `no` |
| "Interested" | `answer create <ref> interested`, and `answer remove <ref>` to take it back |
| The page of offers, and one kind of them | `offer list`, and `offer list --kind <kind>` |
| "Publish event" | `event create --title <title> --when <time> -m <text>`, with `--ends <time>` for an end, and `--image <file> --alt <description>` for each image |
| "Yes", "Maybe" and "No" | `answer create <ref> yes`, `maybe` or `no`, and `answer remove <ref>` to take it back |
| "Add a date", on your own offer to teach | `event create --offer <content> --when <time> -m <text>`, with `--ends <time>` for an end |
| "Cancel event", and "Cancel" on an event under its offer | `event cancel <content>` |
| The page of events, and with a tag | `event list`, and `event list --tag <tag>` |
| The page that a ghost opens | `ghost list <connection>` |
| "Preview their posts" | `ghost preview <public key>` |
| "Check for ghosts" | `ghost check <ref>` |
| "Try to fetch", in the card of an item that is not here | `item find <public key>/<contentid>` |
| "Look for it" | `ghost find <ref>` |
| The connections | `connection list` |
| The page of messages | `group list` |
| "Send" | `message create --with <who> -m <text>`, with `--with` once for each person |
| The heading of a group, and Return | `group set --with <who> --title <title>` |
| "Stop reading" and "Read it again" | `group stop --with <who>`, `group resume --with <who>` |
| The other choices on the Settings page | `memory show`, and `memory set preferences <json>` |
| The list of what is not published | `repository changes` |
| "Check for updates" | `app check` |
| "Update" | `app update` |
| The version, at the bottom left | `app show` |

Three things are only there:

1. `repository verify` checks every file of yours and of your connections, and names each
   one that fails.
2. `item remove <content>/<version>` removes one version and keeps the others. The app
   does this only for one that cannot be read.
3. `file get <public key> <name> --out <path>` writes an image from a post to a
   file. One in a private post needs `--item <contentid>/<version>` too, the post
   that shows it.

## If something looks wrong

| What someone sees | What to do |
|-------------------|------------|
| Another person's change is missing | Check that they published, then press "Fetch" |
| Someone's reply never appears | Add them as a connection, or press "Check for ghosts" under it |
| A ghost beside a connection's name | They answer people you do not follow. Press it for the first four, and a link to all of them |
| "A reply by someone you do not follow" in a thread | A connection answered it. Press "Look for it" to read it from its author's repository |
| "An item by someone you do not read" in a post | The post links to something that is not here. Press "Try to fetch" to read it from its author's repository |
| "(not here)" or "(private)" after the words of a link | What it leads to is not on this computer, or is private. Nothing opens |
| "A private item by …" in a message or a post | It links to something that you cannot open, or a public post links to something private. Ask whoever wrote it |
| "… cannot open what this links to" after you save | You linked to something of yours, or to a message, that they are not among the readers of. Edit what you wrote, or send them the words |
| No "Reply" under "Something by … that is not here" | nntp2 cannot tell who may read an answer to what is not here. Press "Fetch", or follow its author |
| "None of your connections says where they publish" under such a reply | Nobody you follow has a connection line for its author, so it cannot be read |
| "[image: …]" in place of a picture | The file is missing or was changed, or it is on another site. The app loads nothing from other sites |
| "That file could not be read." beside "Add image" | The file was moved or deleted, or you may not open it. Choose it again, or choose another |
| "another connection is already called …" | Enter another display name |
| "Something stops a publish" over the tabs | Press it, fix the problems listed there, then publish. "Remove" beside one deletes the file it names |
| "the profile there is for …" when adding a connection | The key and the location do not belong together. Ask the person for their line again |
| "nothing was published: what there is to publish changed after you were shown it" | Something else changed your content while the question was open, such as a command in a terminal. Read the list again, then publish |
| "an earlier publish may have arrived" when publishing or discarding | Connect to the network and try again. The app has to look at what your repository has before it replaces anything |
| "your repository has commits that this computer does not have" | You published from another computer. Bring this one up to date with git |
| "could not copy …" when adding a connection | Press "Troubleshoot" under the error |
| "Saved, and not published yet" | Read why, and put it right. The next thing you do tries again, and so does "Publish" |
| "Could not publish." at the foot of the left column | Read why, and press "Test where you publish" beside it. It opens "Publishing and hosting" and tests the place, and says what to do |
| "Your profile is saved, and not published yet" | Read why, put it right, and press "Try again" |
| "… has no repository on GitHub whose name ends in -nntp2" after "Find" | Ask them for the address of their repository, and find that |
| "this repository has no profile yet" | Ask its owner to publish |
| A name under "Not in your profile" | Nothing is read from it, and "Fetch" deletes it |
| A connection with an old "fetched" time and a warning | Their repository could not be reached. You still see the last copy. Press "Troubleshoot" beside it |
| "!" beside a connection | They moved, could not be reached or have not been fetched. Press it: it leads to their row, which says what to do |
| "Your old place is behind" over the tabs | You are moving, and the last publish did not reach the old place. Press "Publish" to try again. If that host is gone, press "Stop publishing to the old place" in "Publishing and hosting" |
| "No one can add you as a connection" on your profile page | Your repository also holds someone else's profile. Run the commands shown there, then press "Check again" |
| "no post of yours uses this image", or "this file", in the list of what is not published | Press "Remove" beside it |
| "no post of yours that can be read uses this image" in the list of what is not published | Remove the post in the list that cannot be read, or update nntp2 if it is in a newer format |
| "nntp2 has changed since this app started" at the bottom left | Press "Restart", then "Restart now". If it is "How to restart", press that: it says what to do |
| "How to update" in place of "Update" | Press it. It says why the app cannot update itself, and what to do |
| "They publish with a newer version of nntp2" beside a connection | Update nntp2, with "Check for updates" at the bottom left. What you can read of theirs still shows |
| "Cannot be chosen yet" beside someone in a private post | Ask them to update nntp2, and press "Sign and publish my profile" on their profile page. Then press "Fetch" |
| "Does not have you as a connection" beside someone in a private post | Ask them to add you. They see the post after that |
| "No one can write to you privately yet" on your profile page | Press "Sign and publish my profile" |
| "this leaves out: …" beside a private reply or edit | You have no encryption key for those people. Add them as connections, or go on without them |
| "… has to add you first" beside someone in "New message" | A group starts with people who follow each other. Ask them to add you, then press "Fetch" |
| "… could not be read, so newer messages may be missing" in a group | Their repository could not be reached, or they moved. If you know where they publish now, add them as a connection |
| A warning beside a connection | Read it. If it says the public key is different, ask them before you trust it |
