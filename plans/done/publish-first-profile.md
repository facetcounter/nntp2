# Publish the profile by itself

## Goal

Whatever a user does to their profile is published as they do it: making it,
changing the handle or the bio, and adding or removing a connection. Nobody
posts before their profile is out, so a friend who tries to connect always
finds one. Posts still wait for "Publish".

## Design

### What publishes itself

1. Every verb that signs the profile again: `identity set`,
   `connection create` and `connection remove`, and each one that a later plan
   adds. A connection is a line in the profile, and the profile is one file, so
   its parts cannot go out apart from each other.
2. It holds for everyone, whatever they chose under
   [when to publish](../ready/publish-modes.md).
3. Such a verb has `publishes: "profile"` in its definition. The verb itself
   saves, as now. The app and the command then run `repository publish` with
   `{ only: "profile", confirm: true }`. So a slow network never holds up
   a save, and a script that runs a verb publishes nothing by surprise.
4. The button, or the command, is the user's yes. There is no second question.
   What will be public is said beside the button, before it is pressed:
   1. "Save and publish" for the profile, with "Your handle, your bio and your
      public key become public, for good."
   2. "Add and publish" and "Remove and publish" for a connection, with the
      text that is there now about connections being public.
   3. A command prints the same text after it has saved, and its help says
      that it publishes. The first `identity set` asks before it does anything,
      because it makes the public key public; `--yes` skips that.

### Publishing the profile alone

`repository publish` with `only: "profile"` commits the profile, `.gitignore`
and the index, and pushes. Posts that wait stay where they are.

1. It checks the profile, the key file and the commits to push, as every
   publish does. A post that is broken does not stop it.
2. The index may name only what is published. It is made from the files in the
   last commit, with the new profile, and not from what is on disk. Otherwise it
   would name posts that nobody can fetch, and give away that they exist.
3. Commits that an earlier publish could not push go with it. The user had
   already published those.
4. `shown` is not needed, because the profile is all that it can add.

### Posting comes after

1. `post create`, `reply create` and `reaction create` refuse until the profile
   is published: "Publish your profile first, so that people can find out who
   wrote this." It is published when the branch of `origin`, as this computer
   last saw it, has a profile for the user's key. That needs no network.
2. `Stage` gets `not-published` between `no-profile` and `ready`. The app stays
   on the last step of setting up, with "Publish your profile" and why it
   failed the last time. A user who has published before never sees it.
3. With the `branch` setting on, the profile that the branch was made with
   counts.

### When it does not work

1. The profile is saved, and the app says "Saved, and not published yet", with
   the reason and a button to try again. A command says so on standard error and
   exits with 0.
2. The next change to the profile, or the next publish of anything, takes it
   along.
3. The list of what is not published then has "your profile" in it. That is the
   only time it does.

### Left out

1. Publishing the handle, the bio and the connections apart from each other.
2. Anything about when posts are published: [publish-modes](../ready/publish-modes.md).

## Steps

1. The index of what is committed, with another profile.
2. `only: "profile"` in `repository publish`.
3. `publishes` on the verbs, and the commands.
4. The stage `not-published`, and what refuses until it is over.
5. The app: the buttons and their text, the setup step, and trying again.
6. The scripts that set up simulated users, and the documents.

## Tests

1. **The profile alone:** with a post waiting, a new handle goes out, and the
   post does not. The index on the host does not name the post. The post is
   still listed as not published, and goes out with the next publish.
2. **A broken post** does not stop the profile. A profile that is broken, or a
   key file that git does not ignore, does.
3. **Each verb that signs the profile** has `publishes: "profile"`, checked by
   running every one and looking at whether the profile changed.
4. **Posting first:** a post, a reply and a reaction are refused before the
   profile is out, and work after it, with no network.
5. **No network:** the profile is saved, the stage is `not-published`, and
   trying again finishes it.
6. **Connections:** adding and removing one each reach the host without
   "Publish".
7. **The app** shows what becomes public before each button, and opens no
   dialog after it.

## Docs and skills

1. **README:** "Getting started", "Following someone", `identity set`,
   `repository publish`, `connection create`, `connection remove` and "The local
   app".
2. **Skills:** app and verbs, where they say that nothing is published unless
   the user presses "Publish", and commands, for the index.
3. `docs/walkthrough.md`, where someone sets up and where they connect, and
   `site/verbs.ts`.

## Done when

1. A new user saves a handle, and a friend connects to them straight away.
2. With a post waiting, adding a connection publishes the connection and not
   the post.
3. `npm run check` passes.

## Result

Built as planned. The profile is committed alone by `commitProfile` in
`src/own/publish.ts`, with an index made from what is committed. `isPublished`
and `committedFiles` are in `src/git.ts`, `publishes` and `publishedUser` in
`src/verbs/verb.ts`, and the commands publish the profile from `command` in
`src/cli.ts`. The app does it with `useProfileChange` in `app/web/queries.ts`,
and `app/web/useAddConnection.ts` holds the form that adds someone. The tests
are in `test/publishprofile.test.ts` and beside the front end's code.

What differs from the plan:

1. More than posting waits for the profile. Nothing that changes what the user
   wrote or whom they follow runs before it is out: also messages, edits,
   removals, `file remove`, `connection create`, `connection remove` and
   `repository upgrade`. Making a profile is the first step to making anything,
   so there is no reason to let someone go on before it has worked.
2. The public key is shown before the button that adds someone, and not in a
   dialog after it. With a publish in the button, a check afterwards would come
   too late. With only an address, "Show their public key" reads it first. The
   command still prints the key afterwards, and `--key` checks it before.
3. `repository upgrade` signs the profile too, and does not publish it by
   itself. It signs every post again as well, so all of it waits for
   "Publish". It is the one exception, and the test names it.
4. The profile is held back when an earlier publish failed and its commit has
   something that the user removed since. Publishing the profile would
   otherwise send it, without a press of "Publish". This is only a guard: the
   fault is the issue
   [removed-post-published](../../issues/fixed/removed-post-published.md), and
   its fix has taken `holdsRemoved` out.
5. The command has `repository publish --only profile`, so that there is a way
   to try again without publishing the posts that wait.
6. `PublishState` has `unpushedProfile`, so that the app knows that a profile
   is in a commit that did not arrive.
7. The list of what is not published has "your profile" in it after an upgrade
   as well. After a push that failed it is a commit that is not pushed, and the
   list says that the profile is in it.

The walkthrough was changed to match, and has not been run: it publishes to
GitHub.
