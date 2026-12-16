# When to publish

Let the user choose when what they write is published: when they say so, or at
once. Where it is published is something else, in
[where-you-publish](../ready/where-you-publish.md), and this choice is the same
for every destination.

1. **On demand.** What there is now: a change is saved, and nothing is
   published until the user presses "Publish" or runs the command.
2. **Continuous.** Each action that changes the user's own content, such
   as a post, a reply, a reaction or an edit, publishes it at once, and
   pulls from their connections in the same step. It is not a timer and
   nothing runs in the background: it happens when the user acts, and only
   then.

Continuous mode makes the app feel like the ones people know: you post and
it is out, and you see what others wrote since.

## In the app

1. The choice is on the [Preferences page](../done/preferences.md), under
   "Publishing", with "Ask before publishing". It is not at the top of the
   page: it is chosen once and seldom changed. It is called "When to publish",
   and never a mode, in what the user reads.
2. The bar above the feed shows what the choice means now. With continuous it
   says that what you write is published at once.
3. A refresh button pulls from the user's connections, with either choice.
   "Fetch" in the bar does this already.
4. Beside the button, the time of the last refresh: when a pull last ran,
   from the button or from an action in continuous mode, whether or not
   every connection answered. The bar shows when anything was last fetched,
   so a pull that nobody answered does not change it.

## Rules it changes

It changes rules that are written as "never" today. "The front end" in the
[app skill](../../.claude/skills/app/SKILL.md) says to commit and push only
from "Publish", after showing the files and the warning, and never as a
side effect of saving. The API refuses to publish without `confirm: true`,
and the [verbs skill](../../.claude/skills/verbs/SKILL.md) says no way of
calling `repository publish` may publish by default. Those rules are there
because publishing is permanent. Change the skills in the same commit as
the plan.

## Open questions

1. What stands in for the warning in continuous mode. Is it shown once,
   when the user turns the mode on, and is that their answer for every
   publish after it? "Don't show this again" in the publish dialog is
   already such an answer, for on demand. With
   [private posts](../done/private-posts.md) there are two warnings, each
   with its own answer, and continuous mode has to respect both.
2. What a new user starts with. On demand is the careful one. The choice
   can be kept as "Don't show this again" is, in the browser, for one
   identity on one branch. The command line would not see it there.
3. Is it one verb that does all three, such as `post create` with the mode
   on, or does the caller run `post create`, `repository publish` and
   `connection pull` in turn? The command line needs the same answer as
   the app.
4. A push or a pull can fail or be slow, with no network or a connection
   that is gone. Is the change still saved, what does the user see, and
   when is the publish tried again?
5. Does a removal publish at once too? It cannot take back what was
   already published, but it is the action a user is most likely to want
   a moment to think about.
6. A problem in the tree stops a publish today. In continuous mode that
   would stop every action until it is fixed.
7. Whether the pull happens before the action, so that a reply is made
   with the newest thread in view, or after.
8. Whether changing the profile or a connection counts as an action that
   publishes.
9. Where the time of the last pull is kept, so that it is still there
   after the app starts again. Each copy has its own `fetchedAt` in
   `src/views.ts`, but none of them says when a pull last ran.
10. Whether the choice is a `switch` or two radio buttons, by the
    [web-platform skill](../../.claude/skills/web-platform/SKILL.md)'s
    guides and the
    [accessibility skill](../../.claude/skills/accessibility/SKILL.md).
