# Publish a new profile by itself

As soon as a new user's profile holds enough for someone to connect to them,
publish it without waiting for them to press "Publish". Today it stays on
their computer, so a friend who tries to connect is told that the repository
has no profile yet.

## Open questions

1. What is enough? A profile needs only a handle. Is that the moment, or is it
   when the user says that the profile is finished?
2. Does it happen only the first time, or for every change to the profile?
   Every change is part of what [publish modes](../ready/publish-modes.md) asks.
3. How is the user told, before they save, that this makes their handle and
   public key public for good? The [app](../../.claude/skills/app/SKILL.md)
   and [verbs](../../.claude/skills/verbs/SKILL.md) skills say that nothing is
   published unless the user asks, so a button that says "Save and publish"
   may be the answer. Those skills change with the plan.
4. Does it publish the profile alone? A publish takes everything that is
   saved, so a post written earlier would go out with it.
5. What does the user see when the push fails, and when is it tried again?
   The app has to say that nobody can connect to them yet.
6. Does the command line do the same after it makes a profile, or say what to
   run?
