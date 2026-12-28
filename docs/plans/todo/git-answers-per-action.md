# Git answers for the length of an action

Ask git each question once for a whole action, such as working out what a
publish would send, in place of once for each function that needs the answer.
Publishing in the app would then be quicker. Each run of git takes about 30 ms
to start, and the same question is still asked many times in one action.

In the test "without everyone's encryption key, nothing is sent or edited" in
`test/groups.test.ts`, git still runs 757 times. Of those, 134 are the
`for-each-ref` in `originOf`, one for each function of the publish state, 74
are `rev-parse --verify HEAD`, and 45 are the read of
`remote.nntp2-before-move.url` in `oldPlace`. See the result of
fewer-git-calls.

## Open questions

1. How an answer is kept safely. One that is stale could make a publish send
   the wrong thing, or say that something is published when it is not, so it
   has to end with the action and never cross `changing` or `sending`.
2. Whether to pass the answers as an argument, such as an `Origin`, or to keep
   them for the length of a call in the way `holding` does in
   `src/own/lock.ts`.
3. Whether splitting `test/groups.test.ts` into several files is worth it
   after this, since it is still the slowest file.
