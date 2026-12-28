# Fewer git calls

## Goal

The tests and the app run git far less often for the same work, so a full
`npm test` takes about half as long, and every action in the app is quicker.

## Design

### Why

`npm test` takes about 14 minutes. The tests add up to 4,294 seconds, and Node
runs seven files at once, so balancing the files cannot bring it below about
10. The time goes into starting git. One test in `test/groups.test.ts`, "without
everyone's encryption key, nothing is sent or edited", ran git 1,066 times in 31
seconds, and git's own work in those runs was 6 seconds. Each start costs about
30 ms, and most are `spawnSync`, which blocks everything else in the process.

The same questions were asked again and again:

| Question | Calls | Where |
|----------|-------|-------|
| `rev-parse --show-toplevel`: is this a repository? | 208 | `isRepository` |
| `rev-parse --verify --quiet HEAD`: is there a commit? | 145 | `hasCommits`, `headCommit` |
| `rev-parse --git-path`: where does git keep this file? | 116 | `gitPath` |
| `rev-parse --verify --quiet @{upstream}`: is there an upstream? | 72 | `published` |

Measure it with `GIT_TRACE2_PERF=<file>`, which writes a line for each run of
git, and count the lines with `| exit `.

### 1. `isRepository` looks at the disk

1. A directory is the top of a working tree when it holds `.git`: a directory
   in a clone, or a file that starts with `gitdir: ` in a worktree. Nothing
   else is checked, and git is not run.
2. A `.git` that is broken passes this check. The next git command fails with
   git's own message, which is thrown as now. Today the check fails first.
3. `fs.realpathSync.native` is no longer needed here: nothing compares names.
4. A `.git` in a directory above does not count, as now. That is why the check
   exists: without its own repository, git would use the one that holds `me/`.

### 2. One git call where there are two or three

Ask the question that matters, and read its failure, in place of asking first
whether it can be asked.

1. `published` gives `@{upstream}`, or `--remotes=origin` when there is no
   upstream. Find both with one `for-each-ref`, which also gives what
   `publishedRefs` needs, in place of `rev-parse` and then `for-each-ref`.
2. `unpushedCommits`, `unsentCommits` and the name lists run `rev-list` on
   `HEAD`. With no commit, git fails with "bad revision" or "unknown revision",
   and that failure means "none": the function gives what `hasCommits` false
   gives today. Any other failure is thrown, as now. Then `hasCommits` is not
   called first.
3. `headCommit` and `hasCommits` stay for the callers that ask them alone. A
   function that needs both asks `headCommit` once and uses the answer for both.
4. Each function keeps its result for every case it has today. A test for each
   case comes first, where there is none: no commit, no upstream, nothing
   unpushed, something unpushed.

### 3. The files nntp2 keeps beside git's

`gitPath` runs git to find where a file goes in git's directory. nntp2 asks it
for its own three files, `nntp2-lock`, `nntp2-sending` and `nntp2-stopped`, on
every change.

1. A new function, `ownGitFile(dir, name)`, works the path out from `.git`, which
   change 1 reads already: `<dir>/.git/<name>` in a clone, and
   `<gitdir>/<name>` in a worktree, with `<gitdir>` from the `gitdir: ` line,
   resolved from `dir` when it is relative.
2. That is where `git rev-parse --git-path` puts a name that git does not know,
   in both cases: a file of each worktree's own, not one they share. A test
   compares the two, in a clone and in a worktree.
3. `gitPath` stays for git's own files, `info/attributes`, `index` and
   `FETCH_HEAD`, where git decides what is shared. They are asked for rarely.

### Left out

1. Keeping git's answers for the length of an action. It would save more, but an
   answer that is stale could make a publish send the wrong thing, or say that
   something is published when it is not.
2. Splitting `test/groups.test.ts` into several files. It saves time only while
   it is the slowest file, and is worth measuring again after this.

## Steps

1. Count the calls in the test above, as it is on `main`, and time `npm test`.
2. `isRepository`, with its tests.
3. `ownGitFile`, and the three files that use it.
4. The tests for each case under 2, then the changes to `published`,
   `publishedRefs`, `unpushedCommits`, `unsentCommits` and the name lists.
5. Count and time again, and write both in the result.

## Tests

1. **A repository:** a clone, a worktree, and a directory inside a clone, which
   is not one. A directory with no `.git` is not one, and one whose `.git` is
   broken is, and the next git command fails with git's message.
2. **Own files:** in a clone and in a worktree, `ownGitFile` gives the path that
   `git rev-parse --git-path` gives, for each of the three names.
3. **Commits:** each function under 2 gives what it gave before with no commit,
   with no upstream, with an upstream, with nothing unpushed and with commits
   unpushed. A failure that is not about a missing commit is thrown.
4. **Fewer calls:** the test above runs git at least 40% fewer times than on
   `main`. It is not a test in the suite, because the number changes with any
   work, but the result says what it was.

## Docs and skills

1. The commands skill: when to look at the disk in place of asking git, and that
   a check before a git call is worth it only when the call cannot say the same.
2. README: nothing changes for users.

## Done when

The test above runs git at least 40% fewer times, `npm test` is faster than on
`main`, and `npm run check` passes.

## Result

1. `isRepository` in `src/git.ts` looks for `.git` in the directory and runs
   no git. `ownGitFile` gives where `nntp2-lock`, `nntp2-sending` and
   `nntp2-stopped` go, and `src/own/lock.ts` and `src/own/stopped.ts` use it.
2. `originOf` gives the upstream and every branch of `origin` from one
   `for-each-ref`, for `published`, `publishedRefs` and `originRefs`.
   `unpushedCommits`, `unsentCommits` and `inUnsent` run git on `HEAD` straight
   away, and `orNone` reads a missing `HEAD` in git's message as "none".
3. More than the plan: `keepBytes` finds `info/attributes` from the disk,
   through the `commondir` file of a worktree, as git does. It ran 52 times in
   the test, not rarely as the design said. `gitPath` stays for `index` and
   `FETCH_HEAD`.
4. More than the plan: the git runs whose message is read have `LC_ALL=C`
   (`IN_ENGLISH`). Git speaks the user's language, and a missing `HEAD` would
   otherwise be thrown. Asking `hasCommits` after a failure instead cost 24 runs
   in the test.
5. Tests are in `test/askinggit.test.ts`. The commit cases passed on the code
   before the change.
6. Measured on "without everyone's encryption key, nothing is sent or edited".
   Before the merge of #96 it ran git 1,069 times. After it, and before this
   work, 1,132 times in 36 s: #96 added 91 reads of `git config`. Now it runs
   git 757 times in 22 s. That is 33% fewer, short of the 40% in "Done when",
   and the user agreed to stop there. The rest is the same question asked again
   within one action, which "Left out" rules out: 134 `for-each-ref` in
   `originOf`, 74 `rev-parse --verify HEAD` and 45 reads of
   `remote.nntp2-before-move.url` in `oldPlace`. The stub
   git-answers-per-action has them.
7. `npm test`: before #96, 569 node tests took 660 s, and 678 s in all. After
   this work, 603 node tests, with #96's own, took 646 s, and `npm run check`
   695 s in all. The suite is about as long as the slowest files, so
   splitting `test/groups.test.ts` is worth looking at again, in the same stub.
