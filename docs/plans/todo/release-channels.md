# A stable branch and a branch for what is next

The one public repository gets two branches. `main` holds releases, which
are few and are hardened first. `next` holds what is being built and
changes often. Today every merge to `main` reaches everyone who presses
"update", the version is `0.0.0` and there are no tags. It starts with
[version-1](version-1.md), because until then nobody is on a stable copy
to protect.

## Decided

1. Both branches are in the one public repository. There is no private
   copy beside it.
2. Nobody is offered `next`, in the app or in the installer. Someone who
   installs nntp2 gets `main`. `next` is reached by checking out the
   branch, which is what a developer does, and what the servers used for
   trying things run.
3. "Update" in the app follows whichever branch is checked out. Nothing in
   the app names the two, and there is no setting.
4. `next` publishes whatever its code writes, with nothing held back.
   Someone on `next` accepts that their content can drift from what is
   released, and that nobody brings it back. Most changes to the format
   are additions that old readers survive, and this goes on as before.
5. A changeset may change while it is only on `next`. The release that
   carries it to `main` fixes it. The `changing-the-format` skill says
   "never change one that is on `main`", which stays true as written.
6. A release carries at most one new format version. Every change to the
   format between two releases is folded into one changeset.
7. How a release is made is written down in a `release` skill in
   `nntp2-dev-context`, which only the user starts. It is written during
   the first release, from what was done.
8. A copy of nntp2 that has fallen behind the current release is not
   supported. Someone who uses two computers keeps both up to date. Nothing
   is built, tested or fixed for an older copy that meets content a newer
   one wrote: it may misread it, and may call an image unused that a newer
   version of a post still names. The `release` skill says so when it is
   written.

## Open questions

1. What "update" follows on `main`: a tag for each release, or the tip of
   the branch. [update-app](../done/update-app.md) follows `origin/main`
   as it is.
2. What a release is: who decides, what is run first, and how long `next`
   is left alone before it. Whether `npm run check`, the walkthrough and
   the reviews in `docs/plans/reviews/` are all of it.
3. A fix that cannot wait for a release. Whether it is made on `main` and
   merged into `next`, or made on `next` and picked across.
4. How versions are numbered, and what the app shows on each branch.
5. Where a pull request goes, from the project and from someone outside.
   The branches skill says never to commit to `main`. That stays, and
   `next` becomes what a branch is made from.
6. Where plans and issues are read from, when `next` has moved a plan to
   `done/` that `main` does not have yet. The roadmap on the site is built
   from one of them.
7. An issue with a `Hold:` line is kept out of every commit until it is
   fixed. On `next` a fix is public before the release that carries it.
8. Which branch the site is built from, and what it says of each.
9. What changes in `nntp2-dev-context`: the worktree script, `work-status`
   and the skills take `origin/main` as where work starts and ends.
10. Folding several changes into one changeset means that content written
    on `next` under an earlier form of it may not be read by the final
    one. Whether the code on `next` says anything when it meets such a
    file, or treats it as any file that breaks a rule.
