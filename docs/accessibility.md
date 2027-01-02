# Checking accessibility by hand

The local app is meant to meet [WCAG 2.2](https://www.w3.org/TR/WCAG22/) at
level AA, so that everyone can use all of it. `npm run check` finds what a
machine can find: a button with no name, a colour that is too weak. It cannot
say whether the app makes sense to someone who does not see it. Go through this
list when you change what the page shows.

Run the app as a simulated user, as "Simulating several users" in the
[README](../README.md#simulating-several-users) says, so that nothing you do
here is published as you.

## The tasks

Do each of these twice: once with the keyboard alone, and once with
VoiceOver in Safari, which Command-F5 turns on and off.

1. Set up: choose a handle, make a key, publish a profile. Use a user directory
   with nothing in it.
2. Go past the header, the connections and the tabs with "Skip to the content". Then go
   back to the tabs with Shift and Tab, and open another: the open one is said to be
   the current page.
3. Write a post with a title and an image, and describe the image.
4. Reply to a post. Cancel a reply.
5. Press "React" under a post and add one of the emoji. Press it again, then
   "More emoji", and search for one. Close it with Escape, open it again and
   choose one. Take a reaction back.
6. Edit a post. Cancel an edit.
7. Remove a post. Cancel a removal.
8. Add a connection, look at its details, and remove it.
9. Publish, and look at the list of what is not published.
10. Change the look and the theme on the Settings page. Choose "At once" under
    "When to publish", cancel, choose it again and say yes. Then add a reaction:
    "Published" is read out. Go back to "When I press Publish". Do the same with
    "Publish what you write at once", the box over the tabs: what it
    does is read out with its name.
11. Press "Check for updates".
12. Press the ghost beside a connection's name, go to one of the people in
    the list, preview their posts, press "Connect" and "Cancel", and go
    back to the feed.
13. Press "Check for ghosts" under a connection's post, then
    "Hide ghosts".
14. Open "Connections", press "Test all", and open and close the checks of one.
15. Send a message to two people, answer in the group, edit and remove a message,
    and stop reading the group. Put an emoji in a message with "Add an emoji to your
    message": the focus is back in the box, after the emoji, and Escape in the picker takes
    it back to the button. Press "Fetch" while you are typing a message: the
    focus stays, and how many messages came is read out. Turn on "Return sends", which
    says what it does, and send one with Return: the focus is on "Cancel" in the
    question, and after "Publish now" it is back in the box.
16. Press "!" beside a connection that could not be reached. In "Publishing and hosting", under the gear,
    open "Move to another place" and close it again. Go to the other tab with the arrow keys: its name and
    that it is chosen are read out.
17. Press "Votes", and start a vote among two connections, with an option added and one removed.
    Vote on it from another user: the warning is read before "Vote". Follow
    the line over the feed to the vote, sign the result, and cancel once first.
18. Press "Mark as trustworthy" under a connection's post: what it says and who
    can see it are read out. Cancel, then mark it. The focus goes back to the
    button, which is now "Take back your mark". Press it: that copies may remain
    is read out.
19. Press "Acknowledge" under a connection's post. Cancel, then acknowledge it.
    The focus goes back to the button, which is now "Take back". On a post of
    your own that someone acknowledged, press "Confirm" and their name.
20. Press "Look for it" under a reply by someone you do not follow: whether it
    was found is read out, and the focus stays in the thread.
21. Write a post with a `#tag` in it, and press the tag: the link says which
    tag it is, and the focus goes to the page of the tag. Press "Posts" to go
    back, then open the address of a tag nobody used and find "Nothing you
    read has this tag."
22. Press "Photos". Choose a picture, go to the frame with Tab, and move the
    picture with the arrow keys: the frame says that they do. Change "Zoom",
    choose a look with the arrow keys, write a caption, give an alt text and
    post it, all without the mouse. Find the photo, give it a heart, and take
    the heart back: the button says whether it is yours. Remove the photo, and
    find the focus on the heading "Photos".
23. Press the slash key and search for a word that several people wrote: how many
    were found is read out when you pause. Press Enter, which takes the focus to the
    results, choose one kind, and open a reply: the focus is on it, and it is
    said to be the current one. Go back, press the slash key and clear the box. Type
    a slash in a post, which stays there. Turn off "Press / to search" under
    "Settings", and press it again: nothing happens.
24. In the box for a post, type a few words, start a new line and type `[[`. The
    finder opens with the focus in its field. Type a word: how many were found is
    read out. Go through them with the arrow keys: each is read out. Press
    Escape: the focus is in the box, after the two brackets. Type `[[` again on
    another line, and choose one with Enter: the focus is back in the box, with
    the words of the link selected. Do it once more from "Link to an item", in
    the box for a reply, in the box for a message, and in the box that "Edit" opens. Then press the link and the
    card in what you posted. In a chat, link to a private post of yours that the other
    person cannot open: the foot of the left column says so, and it is read out.
25. Press "Offers". Choose a kind with the arrow keys and press "Offer" with
    words and no title: the title is said to be missing, beside its box. Write
    a title, choose a last day, and offer it. Find the offer, go to
    "Available" with Tab and turn it off with the space bar: the focus stays
    on it, and the change is read out. Press "Message" on someone else's
    offer: the focus is in the box for a message, after the title of the
    offer. Go back, and press "Interested" on one that teaches: the button
    says whether you are. On your own offer to teach press "Add a date": the
    focus is in "Starts". Fill it in with the keys alone and publish it: the
    focus is on "Add a date" again. What you added is an event attached to the
    offer. Go to its "Yes", and to "Cancel": each says the day and the time
    that it is for.
26. Press "Events". Press "Publish event" with words and no title, then with a
    title and no start: each time what is missing is said beside its field.
    Fill in "Starts" with the keys alone, and publish it. Find someone else's
    event, go to "Yes" with Tab and press it: the focus stays on it, and it is
    read out as pressed. Press "No": "Yes" is no longer pressed. On your own
    event press "Cancel event": the focus is in the dialog. Say yes to it: the
    focus is on the event, which is read out as cancelled. Then choose
    "Private" with the arrow keys, go to the people with Tab, and tick one with
    the space bar: beside someone who cannot be invited, why is read out. Open a
    group and press "New event": who cannot be invited is read out.
27. With a trackpad, scroll up past the top of the page: a question opens with the
    focus in it. Close it with Escape: the focus is back where it was. Choose
    "Do nothing" under "When you pull the page down at its top" on the Settings
    page with the arrow keys, and scroll past the top again: nothing opens.
    "Fetch" does the same as a pull, so nothing needs the gesture.
28. Press "Messages" and open a group. Go to its heading with Tab: it is read
    out as a button that changes the title. Press it: the focus is in a box,
    and what Return and Escape do is read out. Press Escape, and then change
    the title with Return: each time the focus is on the heading again. In a
    group with a title, all of its people are read out under it, and once.
29. On the Settings page tick "Alert me when a message, a reply or an invitation
    arrives while the app is in the background", and refuse when the browser asks: the
    line that the browser blocks alerts is read out, and the focus stays on the
    box, which is off.

With the keyboard, look for these:

1. You can always see what has the focus, and nothing covers it.
2. When a panel opens, the focus is in it. When it closes, the focus is on
   what opened it, or on the heading above if that is gone.
3. You can leave everything you can enter.

With VoiceOver, listen for these:

1. Each button and box says what it is for, without what is around it.
2. What you did is read out when it is done, and so is an error.
3. A reaction says whether it is yours.

## Size and width

1. Make the window 320 pixels wide, with the browser's tools for small
   screens. Nothing is cut off but the end of your own name
   at the top, and the page does not scroll sideways. The row of tabs, the table of
   connections, and a table or a line of code in a post, may scroll by itself.
2. Set the browser's own text size to twice its usual one: in Chrome,
   "Font size" under "Appearance" in its settings. The same holds.

## Colour

Look at the feed, an open dialog, a warning and an error in the default light
and dark themes. When you add a theme, look at them in that one.
