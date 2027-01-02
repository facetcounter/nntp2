---
name: verbs
description: Read this when you add or change something the user can do, in `src/verbs/`, as a command in `src/cli.ts` or as a route in `app/api.ts`.
---

# Verbs

A verb is one thing a user can do. It is named by two words: the thing it
acts on and the action, as in `connection create` or `repository publish`.
The verbs are the whole of what nntp2 does for a user. The command line and
the local app's API are two ways to call them, and a script is a third.

## Names

1. Name a verb `<thing> <action>`. The thing is a singular noun:
   `connection`, `post`, `identity`. Many kinds of things will be added, and
   an action alone runs out of names: removing an item and removing a
   connection are both `remove`.
2. Use the same action for the same kind of act on every thing: `list` for
   all of them, `show` for one, `create`, `set` for changing a thing there
   is only one of, `edit` for a new version, `remove`. A person who knows
   `connection list` can then guess the next one. Give an act its own word
   only when none of these fit, as with `pull`, `move` and `publish`.
3. Put a verb under the thing it acts on, not the thing it is used with.
   `item edit` works on a post, a reply or a message, so it is not under
   `post`.
4. Name a thing for what it is to the user, not for the file it is kept
   in. The handle and the bio are in the profile, and to the user they are
   part of who they are, so the verb is `identity set`.
5. Give each verb one name. Do not add a short form or a second spelling.
   Two names for one act have to be kept the same forever.

## One verb, defined once

1. Define a verb once, in `src/verbs/<thing>.ts`, with its name, the input
   it takes, the result it gives and the errors it refuses with. A check
   written once for the command and once for the route drifts, and then
   the same input is accepted one way and refused the other.
2. Put in the verb everything that decides what happens: the checks on its
   input, the checks on the user's state, and the calls to `src/own/`,
   `src/connections.ts` and `src/tree.ts`. A verb takes its paths as an
   argument, as those files do.
3. A verb's input and result are plain data that can be written as JSON.
   Their shapes are in `src/views.ts`. Bytes in an input are base64. The one
   exception is `file get`, which gives the bytes of an image.
4. A verb that changes something gives the new state in its result, so a
   caller never needs a second call to catch up. `item edit` and `item remove`
   add `groups` when the item is a message, because the feed does not have it. It adds what the command has
   to say about the change and the state does not show, such as the `key` of
   a new item or what was `removed`.

## The two ways in

1. A command and a route are both thin: each turns what it was given into
   the verb's input, calls the verb, and prints or sends the result. It
   decides nothing. Neither calls the other. A route that ran the command
   would start a process for each request and read its result back from
   text.
2. What differs between them is only the form. A command reads an image
   from a file path and a route takes it in the body, and both hand the
   verb bytes.
3. Every verb has a command and a route. A verb with only one is a thing
   that a script or the app cannot do. Five routes are
   no verb, because they are about the process that answers, and a command is a
   process of its own: `GET /api/server` says when it started and whether its
   code has changed since, `POST /api/server/restart` starts it again with that code, `GET /api/ghost/progress` how far a check has got,
   `GET /api/repository/connecting` which steps of connecting an account are done,
   and `POST /api/ghost/hide` makes it forget what a check of a post found, and
   what lookups in its thread found.
4. The command is `nntp2 <thing> <action>`. The action is a word, never an
   option: each action takes its own arguments, and options are for what
   changes how an action runs, such as `--alias`. A thing with no action
   lists its actions and exits with `2`, so a script that left the action out
   does not look as if it worked. `--help`, `-h` or `help` in place of the
   thing or the action, and `--help` or `-h` straight after the action, print
   the same on standard output and exit with `0`.
5. Every command takes `--json` and then prints the verb's result as JSON,
   the same shape the route sends. Without it, the command prints text for
   a person. A script must never have to read that text.
6. The route is `/api/<thing>/<action>`, with `GET` for a verb that only
   reads the disk and `POST` for one that changes something or uses the
   network. A `GET` takes its input from the query string, as in
   `/api/ghost/list?connection=philLapsley`. Everything in it is text, so the
   `input` of such a verb also takes a number or a yes as text, as `feed search`
   does. `file get` has its input
   in the path, `/api/file/get/<public key>/<name>`, so that an `img` can name
   it. For an image of a private post, `/<contentid>/<version>` follows.
7. `repository publish` must have `confirm: true` in its input, and refuses
   without, except with `atOnce: true`, as under the next rule. The route takes it from the body. The command sets it after
   `--yes` or after the user answers at the terminal. Publishing is
   permanent, so no way of calling the verb may publish by default. It must
   also have `shown`, the `hash` that `repository changes` gave with the list
   that the user saw. Another program can write while the user reads the list.
   `repository discard` takes the same two, because there is no undo.
8. A verb that finds out only while it runs that the user has to decide
   something changes nothing and gives a `question` in its result, as
   `connection move` does. `confirm: true` in the input is a yes. The command
   asks through `asks`, and the app shows the question. Do not publish after a
   result with a question: nothing was changed. When the yes is for something
   that can be another by the next call, take what the user saw as `shown`, and
   ask again when it differs, as `repository create` does with the public key of
   the identity that a repository holds. `memory set` asks when the file there
   does not open, or is not signed by the user, and would be lost.
9. `atOnce: true` in place of `confirm` and `shown` publishes everything that is
   saved. It is refused unless the user chose "at once", which is in their private memory, so a
   stray request cannot publish for someone who did not. That choice was their
   yes to each publish after it, or for whoever is new the button that made
   their first profile, beside which `startsAtOnce` says it. So `repository set`
   needs `confirm` and `shown` itself. Send `atOnce` only after a verb that
   `publishes` content.
10. `result create` without `shown` signs nothing and gives the result with a
   `question`. With `shown`, the hash of that result, it signs, and refuses
   when the result is another by now, as `repository publish` does.

## Adding a verb

1. Write it with `defineVerb` in `src/verbs/<thing>.ts` and add it to the
   list in `src/verbs/index.ts`. The route then exists. Those of `app` are
   plain objects, because `defineVerb` first looks after the user's own files,
   and an update has to work when those cannot be read.
2. Say whether it `changes` something. That chooses the method of the route,
   and a verb that changes something first repairs files that git changed. A
   verb that only reads must write nothing, because a `GET` runs it. Set
   `network` on one that changes nothing and uses the network, such as
   `connection find`. It is then a `POST`, and runs only when the user asks.
3. Say what it `publishes`, when it changes something. The verb only saves, so a
   slow network never holds up a save, and a script that runs it publishes
   nothing by surprise. The app and the command do the rest.
   1. `"profile"` is for one that signs the user's profile. The profile is
      published next, with `only: "profile"`, whatever the user chose.
   2. `"content"` is for one that changes what the user wrote. Only when they
      chose "at once", `repository publish` runs next, with `atOnce`, and then
      `connection pull`. The order is always that one, so that a connection that
      does not answer never holds up the user's post. `repository upgrade` is one
      of these, although it signs the profile, because it signs the posts too.
      So is `repository set`, so that choosing "at once" sends what waits. After it
      with "on-demand", `repository publish` runs with `only: "memory"`, whether or
      not anything waits, so that the user's other computers get the choice. A command says so with
      `memoryNext`. In the
      app, `useLimitPrivateImages` publishes nothing after it: a size is not content.
   3. `"nothing"` is for the rest, such as setting up and fetching.

   In the app, make the change with `useProfileChange` or `useContentChange` to match.
4. Give it a command in `src/cli.ts` with `command`: its arguments, its
   options, and how to print its result.
5. Add it to the commands in the [README](../../../README.md) and to
   `site/verbs.ts`.
6. Test what it gives and what it refuses in `test/verbs.test.ts`. The tests
   there also fail for a verb with no command, and for one that is not in the
   test that compares `--json` with the route. `test/publishprofile.test.ts` fails
   for one that changes something and is in neither of its lists, and
   `test/publishatonce.test.ts` for one that does not say what it `publishes`.

## Refusing

1. Throw `Refused` for anything the user can fix, with a message that says
   what to do. A route answers it with 400. Any other error is a fault, and
   is a 500. `NotFound` is a `Refused` that a route answers with 404.
2. Check what can be checked from the input alone in `input`, and what needs
   the disk in `run`. A command exits with `2` for the first, because its
   arguments are wrong, and with `1` for the second. Throw `WrongInput` in `run`
   when what was given is wrong and only the disk could tell, as for a link to a
   private item. A command exits with `2` for that too.
3. Refuse a field that the verb does not know, with `onlyFields`, when someone
   who sends it would think that it did something.
4. Start `run` with `publishedUser` when the verb changes what the user wrote
   or whom they follow: nobody could find out who wrote something that is out
   before the profile is. Use `readyUser` when it only reads, and
   `identityOf` when it works without a profile. They refuse with the command
   for the next step of setting up, which is in `SETUP`.
5. `answer` is one thing for every kind of content that people answer in a
   word of `ANSWER_WORDS`, in `src/answer.ts`. Add the words that a new kind
   takes to `answer create`, and no second thing. Take who an answer is for from
   `sameReaders`, as a reply does, and return the names it leaves out in
   `notes`. It refuses what is not here, so no verb can answer that. Give no
   option that does it anyway.
6. `memory set` replaces one whole part of the private memory, so whoever calls
   it reads `memory show` first and sends everything that stays. It refuses
   `publishing`, which only `repository set` changes. Neither verb,
   nor any other, puts a value from the memory in a message: a message can end in
   a log. The one exception is the names and regions of buckets, when a verb of `guest` cannot tell which one is meant. A change to the memory `publishes` nothing.
7. Ask for a secret and never take it as an argument: a shell keeps what is typed,
   and other programs can see it. `repository join` takes `code`, and its command
   reads it with `secretLines`. Put no part of a code in a result, a message or
   a log, but for `by`, the `connection` line of the one who shares.
   With a code for an address that the user has already, it changes only the
   sign-in and gives `renewed`: nothing was signed, so publish nothing after it.
8. At Amazon the verbs of `guest` and `bucket list` take a sign-in that may do anything in the user's
   account. Use it for the one call. Put it in no file, result or message, and start
   nothing with it in the environment. Ask for it as for any secret, or take
   `aws-profile:<profile>` and ask Amazon's tool, with `keyFromTool` in
   `src/signins.ts`. A place still goes through `keyOf`, because it needs a key that
   lasts. Get the key with `keyFor` and ask
   who is signed in with `whoIs`, both in `src/verbs/guest.ts`: the second
   says that a refused key of a profile can be for another host.
   At Backblaze take no sign-in, no profile and no bucket: `hosting create` makes a bucket and a
   key of nntp2's own, and `src/guests/kept.ts` alone reads and writes the one file that it is in. The
   key is as strong as the account, so treat it like the master key that `hosting create`
   takes once: in no result, message, log or environment. The results of `hosting` have its name and the path
   of the file, and no key id. Never make a key there without deleting it again, or saying its name,
   when a later step fails. Say that one is gone only when Backblaze deleted it or it is old enough to be in the list of
   keys: a new one is neither listed nor taken for some minutes, which `isNew` in `kept.ts` tells. `refusePasted` keeps a key of Amazon, and the user's own, from being sent there.
   Only `guest create` and `guest code` give a code, once.
   Without a `bucket` at Amazon, a verb of `guest` takes that of the user's own place, and only when there
   is none at that host the one that is remembered there. With several it refuses and names them. Have the page name the bucket each time.
   Refuse what looks like a key in the place of a name, before a host is asked and before anything is
   remembered, and do not repeat it: a label or a new bucket like `AWS_KEY_ID`, and capitals in a new
   bucket at Amazon. `bucketOf` takes such a bucket only when it is the user's own or is remembered
   already, so that what was kept before stays usable.
   After each, `remember` in `src/verbs/guest.ts` puts what the host says in the private memory, so `guest list`
   `changes` something. The host has done its part by then, so a memory that cannot be written is never an
   error: the result says it in `memoryProblem`.
9. Describe a request to Amazon about a guest once, as a `Query` in
   `src/guests/aws.ts`. `commands: true` then gives the same request as a line to copy,
   and the two cannot differ. Keep quotes, brackets and other signs out of the comments
   between the lines: zsh runs a pasted comment as a command.
10. A guest chooses the names of their files. Never put such a name in the address of a
   request that deletes: one with `..` in it would name a file of somebody else. Send it
   in the body, as `remove` in `src/guests/` does.
11. Wrap a call in `refusing` to turn an error of the code in `src/` into a
   `Refused`. Name the kinds of error, unless every one that the call throws
   tells the user what to do.

## Printing

1. Print text in `src/cli.ts` only through `say`, which takes out the
   characters that control a terminal. Other people wrote much of what is
   printed, and an escape sequence could hide or forge what it shows.
2. `feed show` puts a bar before each line of an item's text. Keep anything
   a stranger wrote apart from the line that says who wrote it.
3. With `--json`, print nothing on standard output but the result, and ask
   nothing. An error is `{ "error": "<message>" }` on standard error, with
   the same exit code. A result that the command counts as a failure, such as
   problems found by `repository verify`, is still printed. Something that was
   saved and could not be published is no failure: the command exits with 0,
   and `{ "notPublished": "<why>" }` is on standard error. A choice of when to publish
   that such a publish brought is there too, as `{ "chosenElsewhere": "<when>" }`.
