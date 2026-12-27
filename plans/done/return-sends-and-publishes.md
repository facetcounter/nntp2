# Return sends a message and publishes it

With "Return sends" ticked under the box for a message, Return sends the
message and publishes it, as a chat does. A publish sends everything that
waits, so the app publishes without a question only when the message is all
there is.

## Goal

The user said, while reviewing the app on 2026-12-26: "in messages toggle
return to send under the message box", then "in that case return publishes.
Give a warning with a don't show again", and then chose this design and
added: "there's already a don't show again for the dialogue that shows
changes before publishing."

## Design

"Return sends" is built already, in `Write` in `app/web/Group.tsx`: a
`Choice` kept in this browser under `return-sends`, off at first. Return then
sends, and Shift and Return starts a new line. This plan adds the publish.

1. **Only for Return.** "Send" does what it did. So does Return when the
   choice is off.
2. **After the message is saved**, the app looks at what waits to be
   published.
3. **The message is all that waits:** the app does what a press on "Publish"
   does. The question that shows what will be published, with its "Don't show
   this again", is the warning. It is the one that is there already, with the
   choice for what is private, and there is no new question. Once the user
   has said not to ask, Return publishes with no question.
4. **Something else waits too:** the same question opens every time, also
   when the user has said not to ask, and it shows everything that would be
   published. "Don't show this again" there must not stop this case from
   asking the next time.
5. **"At once"** under "Settings" publishes everything as it is saved, and
   Return is no different from "Send" then.
6. **A first message in a group** still asks what it asks now, before it is
   sent. The publish comes after that.
7. **When the publish is refused or fails**, the message stays saved, and the
   app says so where it says it for "Publish".
8. The request to publish still carries `shown`, the hash of what the
   question showed, or of the one message when there was no question. Say in
   the `app` skill, where it gives the rule for `POST
   /api/repository/publish`, that this is the one publish with no press on
   "Publish", and why it is safe: the state held nothing but the message the
   user had just sent with Return.
9. The note under "Return sends" says what it does: that Return sends and
   publishes, and that Shift and Return starts a new line.

## Steps

1. One place that starts a publish as "Publish" does, which `PublishBar` and
   `Write` both use, with a way to ask whatever the user chose.
2. `Write`: after a send that Return started, look at what waits and do 3 or
   4.
3. The note, the tests, the docs and the skill.

## Tests

1. Return with the choice on and nothing else waiting: the question shows the
   message, and "Publish now" publishes it. With the question turned off, it
   is published with none.
2. With something else waiting and the question turned off, the question
   still opens and shows both. Ticking "Don't show this again" there does not
   stop it from opening the next time something else waits.
3. "Send", and Return with the choice off, publish nothing.
4. With "At once", Return publishes once and not twice.
5. A publish that fails leaves the message saved and says so.

## Docs and skills

1. `README.md`: messages in the section on the app, and "Publishing" under
   "Settings" if what it says about the question changes.
2. `.claude/skills/app/SKILL.md`, as 8 says.
3. `docs/walkthrough.md`, if a step sends a message with Return.

## Done when

At `http://localhost:4010`, in a group, with "Return sends" ticked, Return
sends and publishes a message as the design says, alone and with a post
waiting. `npm run check` passes.

## Result

Built as designed. `useStartPublish` in `app/web/useStartPublish.ts` is the one
place that starts a publish, with `PublishQuestion` in `Publish.tsx` for what it
asks. `usePublishSent` in `app/web/usePublishSent.ts` looks at what waits after
a message was sent with Return.

What the plan left open:

1. More waits also when a commit did not arrive, when the old place is behind
   during a move, and when older copies of a site are still to be deleted.
2. The question that opens when more waits says why it opened. "Don't show this
   again" is there only for a section that is still asked about, and turns off
   the question of "Publish", not this one.
3. A message sent while another publish runs waits for that to end. Several that
   were sent with Return meanwhile go together, and count as the message alone.
4. When a problem stops a publish, no question opens. The message waits, and the
   bar says that something stops a publish, as it does without Return.
5. What Return does is in the words where the pointer rests on "Return sends",
   and the line beside it says that Return publishes too.

Not done yet: a real message sent and published with Return at
`http://localhost:4010`. The page was tried there with answers made up in the
browser.
