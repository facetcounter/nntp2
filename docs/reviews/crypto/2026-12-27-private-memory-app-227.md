# Cryptography review of pull request #227, the settings in the private memory

This record was made on 2026-12-28 from the report and the transcript of the
session. The record rule is newer than the review, so "Scope" was put together
afterwards: the files are those the session read, and which functions it read
in each was not kept. Paths in the report are as they were then: `plans/` and
`issues/` are now `docs/plans/` and `docs/issues/`.

## Scope

1. **What was reviewed:** `git diff 6bf686271f0703b50c70dea53f29ec69884b9339...b1aa2f427f855e44336acd20a55a4aacccc3558b`,
   pull request #227, after it merged.
2. **Files read:** `src/own/memory.ts`, `src/memory.ts`, `src/verbs/memory.ts`,
   `src/seal.ts`, `src/signed.ts`, `src/cli.ts`, "Private memory" in
   `docs/format.md`, `test/memory.test.ts`, and in `app/web/`:
   `useStored.ts`, `useKept.ts`, `MemoryQuestion.ts`, `queries.ts`,
   `Preferences.ts` and the settings that use them, with their tests. In
   part: `src/keys.ts`, `src/own/publish.ts`, `app/api.ts`,
   `docs/walkthrough.md`, and the commands and private-memory skills.
3. **Left out:** `src/private.ts` and `src/own/keyfile.ts`, which the change
   does not touch. `src/seal.ts` was not broken again, because it did not
   change. `npm run check`, the walkthrough and the app. A real browser, a
   real host and Windows.
4. **Full or quick:** full. All nine questions.
5. **Checks broken:** 33, each alone, in copies. 29 were noticed. Those in
   `src/` ran against `test/memory.test.ts`, and those in the page against
   the tests of `useStored`, `Preferences`, `useAskBeforePublishing`,
   `useAskFirst` and `useTheme`.
6. **When and with what:** 2026-12-27, `claude-opus-5-6`, no limit on time.

## Findings and their state

Four findings: one high by the skill's rule, one medium, two low. All four
are fixed after #227.

| Finding | Level | State |
|---------|-------|-------|
| 1, the first publish after the clock was set back can tell that something changed | High | Fixed with [tab-update-marks](../../plans/done/tab-update-marks.md): every publish writes a whole second. A memory that was already published with milliseconds has the fault once more, as the format says |
| 2, no test notices when a running app forgets the memory for a file that is not signed | Medium | Fixed with [tab-update-marks](../../plans/done/tab-update-marks.md): the test covers both files |
| 3, the question to replace a file does not say that someone else put it there | Low | Fixed with [tab-update-marks](../../plans/done/tab-update-marks.md) |
| 4, three texts promise more than the code does | Low | Fixed with [tab-update-marks](../../plans/done/tab-update-marks.md), all three |

## The report as written

Reviewed on 2026-12-27, at `b1aa2f4`, as `git diff 6bf6862...b1aa2f4`, by a
session that did not write the code. No file in the worktree was changed.
Breaks and probes ran in copies outside it.

Four findings: one high by the letter of the skill and small in practice, one
medium, two low. None gives away the key or any text of a memory, and none lets
anyone but the user make one. No finding needs to be held back from the
repository.

"Ran" means that a probe or a break showed it. "Read" means that it comes from
the code or the text alone.

### Findings

#### 1. High by the skill's rule, small in practice: the first publish after the clock was set back can still tell that something changed

Ran.

1. **Where:** `savedAfter`, `src/own/memory.ts:171-177`. The promise is in rule 5
   of the author's tools, `docs/format.md:1378`: "Between two publishes that hides
   up to 999 changes". Rule 2 of "When it is written" in
   `plans/done/private-memory.md:136-138` says the same: one second "after any
   number of changes up to 999".
2. **What goes wrong:** that holds only when the last published `saved` is a whole
   second. With the clock right, or ahead, a publish writes the time to the
   millisecond (line 174). When the clock is then set back, the changes count up
   from there, and cross into the next second after fewer than 999.
3. **Shown by:** a memory published one hour ahead of the clock, changes, then a
   publish. The difference between the two published `saved` headers:

   | Last published at | 0 changes | 1 change | 7 | 60 | 600 |
   |-------------------|-----------|----------|---|----|-----|
   | `.000`            | 1000 ms   | 1000 | 1000 | 1000 | 1000 |
   | `.500`            | 500       | 500  | 500  | 500  | 1500 |
   | `.950`            | 50        | 50   | 50   | 1050 | 1050 |
   | `.999`            | 1         | 1001 | 1001 | 1001 | 1001 |

   So one change shows in about 1 of 1,000 cases, and 60 changes in about 6 of
   100. A difference of more than a second proves that something changed.
4. **What limits it:** it is one publish for each time the clock goes back. The
   next `saved` is a whole second, and then the promise holds. The format already
   says that a wrong clock can show that something changed. The number is what is
   wrong. It has this level only because the skill calls a promise that does not
   hold high.
5. **Why no test sees it:** "while the clock is behind, the times of two publishes
   say nothing about the changes between them", `test/memory.test.ts:554`, makes one
   publish after setting the clock back and before it counts.
6. **Recommend:** write a whole second at every publish, and not only when the
   clock is behind: the first whole second that is not before now and is after
   `last`. Every published `saved` is then a whole second, and 999 is true. It is
   at most one second ahead of the clock, and the format allows it. Test it with a
   first memory that ends in `.999`, and 0 and 1 changes. A memory that is already
   published with milliseconds has the fault once more. Otherwise, correct the
   sentence in the format and in the plan.

#### 2. Medium: no test notices when a running app forgets the memory because of a file that is not signed

Ran.

1. **Where:** `src/own/memory.ts:136`, `...kept` in the `foreign` case.
2. **What goes wrong:** the code is right. With a memory opened and junk then in its
   place, the parts stay, and a yes writes them back. With `...kept` taken out,
   all 52 tests in `test/memory.test.ts` pass. The app would then run with an
   empty memory, and a yes would write an empty one: the stopped groups, the
   times and the settings are gone from the current file.
3. **Why it matters here:** this change made `foreign` a case that asks. The test
   "when a memory that was opened breaks, nntp2 goes by what it read, and replacing
   the file keeps it" covers `broken` only. The test of a foreign file starts with
   nothing opened. The level is the skill's for a guard against lost content that
   has no test.
4. **Recommend:** run that test for both: a file of the user's that is broken, and
   one that Brian signed.

#### 3. Low: the question to replace a file does not say that someone else put it there

Read.

1. **Where:** `src/verbs/memory.ts:52`, shown by `app/web/MemoryQuestion.tsx:13` and
   by `asks` of `memorySet` in `src/cli.ts`.
2. **What goes wrong:** the question is "Your private memory cannot be used. Replace
   it with a new one?", the same for a file that is damaged and for one that the
   user did not sign. The second means that somebody else wrote to their
   repository. The reason is in `problem`, which comes with the question, and
   neither the dialog nor the command shows it there. It shows under "Settings",
   with "Publish", and in `memory show`. But the dialog also opens from "Don't
   show this again" on another page. Rule 4 of the format, `docs/format.md:1371`,
   says to say so and then ask.
3. **What limits it:** the old versions stay in the history on a git host, and
   nothing is written without the yes.
4. **Recommend:** put the reason in the question itself: "Your private memory cannot
   be used: it is not signed by you. ..." Then the page, the command and `--json`
   all have it. Check it in the test of the foreign file.

#### 4. Low: three texts still promise more than the code does

Read, but for item 2, which ran. The README, rules 3 and 4 of the format and
`plans/todo/signed-index.md` match the code.

1. **`.claude/skills/commands/SKILL.md`, rule 11 about publishing** (near line 380):
   "Nobody can then tell which publish changed it." The format and the README now
   say that a wrong clock can show it. Recommend: "While the clock is right,
   nobody can then tell".
2. **`docs/format.md:1296`**, the row of `saved`: "Each save has a later one than the
   last, but for" the last time there is. That holds within one process, or when
   the last file is there and can be read. With the file gone and nothing opened,
   as in a new process, the next `saved` was an hour earlier than the last.
   A yes to replacing a foreign or broken file in a new process does the same
   (read). Recommend: "later than that of the memory it was made from". The
   comment on `savedAfter`, "a later memory never has an earlier time", needs the
   same.
3. **`.claude/skills/private-memory/SKILL.md`, rule 3 of "What to tell a user"**:
   whoever can write there can put back an older one "or take it away, and only an
   app that was running already notices". For one that was taken away, a running
   app keeps what it opened and says nothing: `find` returns no `problem`
   (`src/own/memory.ts:126`). Recommend: "only an app that was running already
   keeps the later one".

### The findings of the review of #224

| Finding | Does the code as merged meet it? |
|---------|----------------------------------|
| 1, an older memory after a restart | **Not fixed, as the user decided.** The format, the README and the plan promise only what a running app does. Finding 4 has the two small places that are left. |
| 2, `saved` counts the changes | **In part.** Fixed from the second publish with a slow clock on. The first one is finding 1 above. Going back to a step of 1 ms, rounding wrongly, and leaving out the order are each noticed. |
| 3, a file that is not signed is replaced | **Yes.** Never opened, left alone by a publish and a start, replaced only after a yes. Replacing it unasked is noticed, and so is taking a yes for a newer file. What the question says is finding 3 above, and the test that is missing is finding 2. |
| 4, errors that repeat the text | **Yes.** Passing on the message of `JSON.parse` now fails a test in `src/memory.ts` and in `src/cli.ts`. |
| 5, four checks with no test | **Yes.** The whole steps, the key that cannot be extracted and the UTF-8 are each noticed now. The fourth, turning an error while opening into `InvalidFile`, was taken out. That is right: `saved` has at most 24 characters by then, and `openParts` catches the errors of the slot and of AES-GCM itself. |
| 6, no limit on `saved` | **Yes.** Checked after the signature and before anything is opened, and when writing. `9999-12-31T24:00:00Z` is refused. At the last time, changes and publishes work, each with a new key. |
| 7, the README | **Yes.** What others see, that every version stays, a key that leaks, an older one put back and one taken away. `ONLY_MEMORY` now says "without your key". |

### The adversarial review of this change

1. **Its finding 1,** an old answer in the browser that turns a question off: met.
   See "What the page does with opened text". Five breaks around it were all noticed.
2. **Its finding 2,** the file deleted at the host: not fixed, as decided, and
   written in the format and the README.
3. **Its finding 3,** what a wrong clock shows: written in both. The 999 beside it is
   finding 1 above.
4. **Its findings 4, 5, 7 and 8:** met.
5. **Its finding 6,** four breaks that no test noticed: all four are noticed now.

### The questions

#### 1. Signatures

Yes. `checkMemory`, `src/memory.ts:176`, checks the signature over the exact bytes,
under the user's own key, before it parses a header. This change moved nothing
before it: `savedTime` comes after the signature, the version, the author and the
type. A file signed by someone else gives `NotTheirs` and nothing is decrypted,
also when it is sealed to the user. An item, a profile and a memory cannot pass
for one another: `test/memory.test.ts`, "a memory is no profile and no item". It
has no id and no version. `author` and `saved` are signed, and both are in the
keys.

#### 2. Keys

Unchanged: `src/seal.ts` is not in the diff. The key string is the 64 characters
of the public key, a fixed name, then `saved`. With `saved` now of one form, no
two inputs can join into the same bytes.

#### 3. Encryption

Yes. Each save makes a new content key and salt, also at the last time there is,
where `saved` stays the same: the keys do not rest on `saved` being new. The only
reader is the author, so readers cannot be shown different texts.

#### 4. Randomness

Yes. Unchanged, and all of it from WebCrypto inside `src/seal.ts`.

#### 5. Other people's keys

Does not apply to sealing: no key from a profile is used. The page puts nothing
of one identity into the memory of another but the look and the answers that a
browser held for no identity. `publish-without-asking` is kept by public key, and
sending another's is noticed by a test.

#### 6. Bad input

Yes. A `saved` that is too long, has four digits, an offset or a time after the
last is refused with `InvalidFile` before decryption, and there is a test of each.
A connection's memory is never opened, so none can stop a feed. One small
difference from the text: `time` in `src/signed.ts:249` takes `24:00:00` and
30 February, which RFC 3339 does not have. That is older, holds for every time in
the format, and here only the user could sign one. No change recommended for this.

#### 7. The secret

1. The secret and the private key never reach the page.
2. Opened text goes to the page through `memory/show` and `memory/set`, whose
   answers have `cache-control: no-store` (`app/api.ts:173`), and stays in the
   memory of the page.
3. No message in `src/memory.ts`, `src/own/memory.ts` or `src/verbs/memory.ts`
   holds a value, and the page's own words for a change hold none.

#### 8. What shows

That there is a memory, when each publish was, its size in steps of 10,240 bytes,
and that a file was left alone when nntp2 cannot use it. With a wrong clock also
what finding 1 and the format say.

#### 9. For good

Nothing that was published stops opening. nntp2 has only ever written `saved` in
the form that is now required, and the fixture in `test/formats/1/` still opens.
The new limit on `saved` is pinned by `test/memory.test.ts` and not by a fixture,
which is right for something that is refused.

### What the page does with opened text

1. **The copy in the browser** is `look`, `light-theme` and `dark-theme`, and only
   from a memory that was saved. Adding another name to it is noticed.
2. **Before the memory is read,** every other choice counts as not made, so each
   question is asked. The same holds when reading it fails.
3. **While the memory has a problem,** only the look is taken from the browser, and
   only the look goes into the new file after a yes.
4. **What was there from before** is sent once to a memory with no preferences, and
   removed once the memory has some.
5. **What is left, and follows from the decision on a deleted memory:** a browser
   that was not opened since the update still holds its old answers. If the memory
   was taken away at the host, and that browser is the first to open the empty
   one, its answers are sent, also "publish without asking". `plans/todo/signed-index.md`
   would close it. Not counted as a finding.

### Compared with what is published

Nothing here differs from the review of #224, since no construction changed: HKDF
is RFC 5869 with SHA-256, and AES-256-GCM is NIST SP 800-38D, with a nonce of zeros
and one text for each key. HKDF itself puts no limit on the length of `info`.
The limit of 1,024 bytes is that of Node, as the format now says in other words.

### Needs a person who knows cryptography

1. The six questions in `plans/reviews/private-memory-review.md`. This change settles
   none. The sixth, about the commitment, was added here as #224's review asked.
2. No new one. `saved` is not secret and need not be new for the keys to be used
   once, so its rounding asks nothing of the cryptography.

### The threat model

1. **Anyone,** who reads the repository with its history for ever. Finding 1.
2. **Whoever can write to the repository.** They can put back an older memory, take
   it away or put junk there, and can neither read nor make one. Findings 2 and 3.
3. **Someone who seals to the user's public key.** Refused by the signature.
4. **Another person at the same browser.** New with this change. They see the look,
   and what was chosen before there was a memory until it is sent. Whoever can use
   the app itself can read all of it, as before.
5. **Another computer or browser of the user's,** with a wrong clock or old choices.
6. A reader, an author in bad faith and a bad encryption key do not apply.

### What was reviewed

1. `src/memory.ts`, `src/own/memory.ts`, `src/verbs/memory.ts`, "Private memory" in
   the format, `useStored.ts`, `useKept.ts`, `queries.ts`, `MemoryQuestion.tsx` and
   the settings that use them, and every text that names the private memory.
2. **The order of reading:** both earlier reviews were read after the code and the
   format, and before the breaks and the probes.
3. **Breaks:** 33, each alone, in copies. 29 were noticed. One of the other four is
   finding 2. Three change nothing that a user could meet:
   1. `opened.get(...)` in the line of `last`, `src/own/memory.ts:208`, is never
      reached with another result than `memory`.
   2. Forgetting what the browser held when only a question came back: only the
      look is held then, and it is never forgotten.
   3. Sending again what another window has sent: the same values are written.
4. **What each ran against:** those in `src/`, all of `test/memory.test.ts`, but for the
   five of findings 4 and 5 of #224, which ran against the one test that should
   notice, and it did. Those in the page, the tests of `useStored`, `Preferences`,
   `useAskBeforePublishing`, `useAskFirst` and `useTheme`.
5. **Unbroken:** `memory` (52 tests), `signing` (26), `private` (22), `privateposts`
   (21), `formats` (6), and in the page `useStored`, `Preferences` and
   `useAskBeforePublishing` (21) all pass.
6. **Not checked:** `npm run check`, the walkthrough and the app, as asked. A real
   browser, a real host and Windows. `src/seal.ts` was not broken again beyond
   finding 5 of #224, because it did not change.

### What would have gone into the repository

Nothing was written there. Once the user has chosen:

1. An issue in `issues/open/` for each of findings 1 to 3 that is not fixed at once.
2. The three texts of finding 4, in the same change as finding 1.
