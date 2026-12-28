# When to publish

## Goal

A user chooses when what they write is published: when they press "Publish",
as now, or at once. With "at once", everything they do goes out as they do it,
and what others wrote since comes in. Nothing asks first.

## Design

Where it is published is another matter, in
[where-you-publish](../ready/where-you-publish.md). This choice is the same for every
destination.

The profile and the connections in it are not part of the choice: they publish
themselves, as [publish-first-profile](publish-first-profile.md) says.
This plan adds to what that one built.

### The choice

1. There are two values, and one choice for everything the user writes:
   1. **When I press Publish.** What there is now, and what a user has who
      never chose.
   2. **At once.** Each action that changes the user's content publishes, and
      then fetches.
2. It is kept in git's own settings for `me/`, as `nntp2.publish`, with the
   value `at-once`. Without that setting it is the first one. So the app and
   the commands see the same choice, a change needs no restart, and it is
   never published. Another computer has a choice of its own.
3. `Status` gets `publishes`, either `on-demand` or `at-once`.
4. Nothing runs in the background. Something is published only when the user
   does something.

### Choosing it

`repository set` is a new verb, with `publish` in its input. The command is
`nntp2 repository set --publish at-once`, or `on-demand`.

1. Turning "at once" on is the user's yes to every publish after it, so it
   asks once. It shows:
   1. What is waiting now, which goes out too, with the public and the private
      warning as the publish dialog has them.
   2. "From now on, everything you do here is published at once: posts,
      replies, reactions, edits and removals. You will not be asked again."
   3. "The time of each thing you do can be seen by anyone, also for private
      posts. Two people who write to each other privately, minutes apart, can
      be seen to be talking."
2. Its input then needs `confirm: true` and `shown`, as that of
   `repository publish` does. It saves the choice, and the caller publishes.
   With something that stops a publish, it is refused and says what.
3. Turning it off asks nothing.
4. In the app it is two radio buttons under "Publishing" on the Preferences
   page, called "When to publish". "Ask before publishing" is under the first
   one, and is hidden with the second, where nothing asks.
5. Nobody is offered it before their profile is published. No step of setting up
   asks for it, "When to publish" is not on the Preferences page until the stage
   is `ready`, and `repository set` refuses until then, as every verb that
   writes content does.

### What happens after an action

1. A verb that changes what the user wrote has `publishes: "content"` in its
   definition, beside the `"profile"` of publish-first-profile. These are the
   ones for posts, replies, reactions, items and images, and
   `repository upgrade`. Every plan that adds a verb decides this for it.
   Setting up, fetching and updating the app have `"nothing"`.
2. The verb does what it does today, and saves. It never publishes: whoever
   called it does that, so that a slow network never holds up a save, and a
   script that runs a verb publishes nothing by surprise.
3. After such a verb, with "at once" on, the app and the command each run
   `repository publish`, and then `connection pull`. The order is always that
   one. A connection that does not answer never holds up the user's post.
4. `repository publish` accepts `atOnce: true` in place of `confirm` and
   `shown`. It is refused unless the choice in `me/` is "at once", so a stray
   request cannot publish for someone who did not choose it. It publishes
   everything that is saved, also what was changed some other way.
5. Several actions close together share a publish. While one runs, the app
   keeps at most one more waiting, which takes everything saved by then. The
   same is true of fetches.
6. A command and the app can push at the same moment. The one whose commit is
   the older is then refused by the host, though its commit is there. So after
   a push fails, look whether the host's branch has the commit, and if it has,
   the publish worked.

### What the user sees

1. The bar above the feed says "What you write is published at once". "Fetch"
   stays. "Publish" and "Fetch and publish" are there only while something is
   waiting, and do not ask.
2. An action shows its result as soon as it is saved. The activity box says
   "Publishing…", then "Published".
3. The question before a removal stays, in the app, with either choice. It is
   about deleting, which is as final when nothing is published. With "at once"
   it has no second question and no warning about publishing.
4. A command prints what it prints now, with "Published." in place of "Nothing
   is published until you run …". With `--json` it prints the verb's result
   alone.

### When it does not work

1. The change is saved whatever happens. The app says "Saved, and not
   published yet", with the reason, and the bar counts what is waiting.
2. It is tried again after the user's next action, or when they press
   "Publish". There is no timer.
3. A command says the same on standard error and exits with 0, because what
   it was asked to do is done. `repository publish` itself still exits with 1.
4. A problem in the tree stops every publish and no save. The bar shows it, as
   it does now, with the button that removes what is wrong.
5. A fetch that fails is a warning on that connection, as now, and says
   nothing about the publish.

### Left out

1. A delay, with "Undo". The user chose immediately.
2. Separate choices for chats, posts or any other kind.
3. Fetching on a timer. New messages arrive when the user does something or
   presses "Fetch", in a chat too.
4. Hiding the times: [signal](../todo/signal.md).

## Steps

1. The setting, `publishes` in `Status`, and `repository set`.
2. `atOnce` in `repository publish`, and the push that another one overtook.
3. `publishes: "content"` on the verbs, and the commands.
4. The app: publishing and fetching after an action, with at most one waiting.
5. The bar and the Preferences page.
6. The documents and the skills.

## Tests

1. **The choice:** without the setting it is "on demand". It is not in
   anything published. `repository set` refuses "at once" without `confirm`,
   with an old `shown`, and with a problem in the tree. Turning it off needs
   nothing.
2. **No surprise:** `atOnce` is refused with the choice off. Running a verb's
   `run` alone publishes nothing with it on.
3. **Every verb that changes something** says what it `publishes`, checked over the whole list, so that a new one cannot
   be forgotten.
4. **The whole way:** with the choice on, Phil posts, replies, reacts, edits and
   removes, each with one command, and the host has each one. A connection's new
   post is there after it.
5. **No network:** the post is saved, the command exits with 0 and says it is
   not published. The next action publishes both.
6. **A connection that never answers** does not keep the post from going out.
7. **Close together:** five reactions at once end with all five published, and
   no more than two publishes run.
8. **Two pushes at once,** the older last: both say that it worked.
9. **The app:** no dialog opens for a publish. The bar, and "Publish" only
   while something waits. "Ask before publishing" is hidden. The question
   when turning it on lists what is waiting.
10. **Setting up:** the choice is not on the Preferences page, and
    `repository set` is refused, until the profile is published.
11. **Accessibility:** the choice is a `fieldset` with a `legend`, and
    "Published" and "Saved, and not published yet" are announced.

## Docs and skills

1. **README:** "Getting started", the command list, `repository publish`,
   "The local app", and each place that says a command does not publish.
2. **The app skill:** "commit and push only from 'Publish'" gets its one
   exception, the choice in `me/`.
3. **The verbs skill:** `publishes`, and `atOnce` beside `confirm: true`.
4. **The structure skill:** what nntp2 keeps in git's own directory for `me/`.
5. **The content skill:** where the warnings show with "at once".
6. `docs/walkthrough.md`, with a scenario where Brian turns it on and replies to
   Phil, and `site/verbs.ts`.

## Done when

1. Brian turns on "At once", writes a post, and Phil sees it after a fetch.
   Brian was asked once, when turning it on.
2. With the network off, Brian's next post is saved and waits, and goes out
   with the one after it.
3. `npm run check` passes.

## Result

Built as planned. `src/own/choice.ts` keeps the choice, `repositorySet` and
`atOnce` are in `src/verbs/repository.ts`. `publishAtOnce` in `src/cli.ts`
publishes and fetches after a command. In the app, `useContentChange` in
`app/web/queries.ts` does, `SyncBar` in `app/web/Publish.tsx` says what waits,
and `app/web/WhenToPublish.tsx` holds the choice and its question. The tests are
in `test/publishatonce.test.ts` and beside the front end's code.

What differs from the plan, or was not in it:

1. The verbs for messages, `file remove` and `repository set` have
   `publishes: "content"` too. With the last one, what waits when "at once" is
   chosen goes out the same way as everything after it.
2. `identity show` says when everything is published at once, so that the choice
   can be seen from the command line.
3. A command that changed nothing, such as a reaction that was there already,
   does not print "Published."
4. A command fetches with `connection pull`, as the plan says, and so does not
   bring new messages from people who are only in a group. The app does, because
   its "Fetch" does. `group pull` is there for the commands.
5. "Saved, and not published yet" does not show when only the profile waits.
   The profile has a notice of its own.
6. Nothing looks on the host after a push fails, as step 6 of the design
   says. unpublished-changes, built at the same time, made every publish on one
   computer wait for the one before, with a lock in `src/own/lock.ts`, so the
   older of two pushes is never the last. The test shows two publishes at the
   same moment, and both work.
7. `repository discard`, also from unpublished-changes, has
   `publishes: "nothing"`: what it leaves is what is published.
8. The two boxes under "Ask before publishing" are still for one browser, while
   the choice above them is for the computer.

The walkthrough has a new scenario, 34, and has not been run: it publishes to
GitHub.
