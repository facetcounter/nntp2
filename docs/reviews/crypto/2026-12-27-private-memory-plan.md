# Cryptography review of the plan `private-memory`

This record was made on 2026-12-28 from the report and the transcript of the
session. The record rule is newer than the review, so "Scope" was put together
afterwards: the files are those the session read, and which functions it read
in each was not kept. Paths in the report are as they were then: `plans/` and
`issues/` are now `docs/plans/` and `docs/issues/`.

## Scope

1. **What was reviewed:** the plan `plans/ready/private-memory.md` at commit
   `bf4fb48a25b59c1ca4c7665040fc78b4d824ef61`, before anything was built. No
   pull request.
2. **Files read:** the plan; `docs/format.md`; `src/private.ts` and
   `src/seal.ts` whole; and in part `src/signed.ts`, `src/profile.ts`,
   `src/tree.ts`, `src/git.ts`, `src/staticcopy.ts`, `src/copies.ts`,
   `src/update.ts`, `src/own/post.ts` and `test/formats.test.ts`.
3. **Left out:** `src/keys.ts` and `src/own/keyfile.ts`, which the plan does
   not change.
4. **Full or quick:** all nine questions, and those of private-posts-review
   that the plan changes. "Break each check" was left out: there was no code.
5. **Checks broken:** none.
6. **When and with what:** 2026-12-27, `claude-fable-5-2`, no limit on time.

## Findings and their state

Thirteen findings: one high, five medium, seven low.

| Finding | Level | State |
|---------|-------|-------|
| 1, a git host shows every change | High | Fixed in part in #224 and #227, and the rest with [tab-update-marks](../../plans/done/tab-update-marks.md), as finding 1 of [the review of #227](2026-12-27-private-memory-app-227.md) |
| 2, signed by the user | Medium | Fixed in #224 |
| 3, a memory that does not open is emptied | Medium | Fixed in #224, and for a file that is not signed in #227 |
| 4, no file pins the bytes | Medium | Fixed in #224 |
| 5, labels and key string not written out | Medium | Fixed in #224 |
| 6, told from a profile by one check | Medium | Fixed in #224 |
| 7, how `src/seal.ts` changes | Low | Fixed in #224 |
| 8, the commit message | Low | Fixed in #224 |
| 9, the size has no greatest value | Low | Fixed in #224, and the README part in #227 |
| 10, an older memory served for the newest | Low | Turned down: the user decided that only a running app notices, and the README and the format say so |
| 11, where opened text goes | Low | Fixed in #224 and #227 |
| 12, the JSON is not checked | Low | Fixed in #224 |
| 13, an upgrade of the format | Low | Fixed in #224 |

## The report as written

Reviewed on 2026-12-27, in the worktree `private-memory-crypto-review` at
`bf4fb48`, by a session that did not write the plan. Nothing was changed: no
code, no plan, no commit.

This is a review of a plan, so there is no code to break. "Break each check"
was left out for that reason, and finding 4 and the answers below name the
tests that the build needs so that a later break is noticed.

Thirteen findings: one high, five medium, seven low. The high one is a
promise in the plan that does not hold on a git host. Nothing found here can
be used against a user today, because nothing is built.

### The questions

#### 1. Signatures

1. **Exact bytes, and the signature first: yes, if the build uses
   `readSigned`.** The plan says "a signed file" and no more. `readSigned`
   (`src/signed.ts:150`) verifies the bytes as they are before anything else.
   The plan does not give the order of the checks or the list of what is
   refused, as "Verifying" in the format does for an item and a profile.
2. **Are the author and the time covered: yes.** `author`, `updated` and
   `type` are headers, so the signature covers them, and the path and
   `updated` go into both keys as well. There is no `id` or `version`.
3. **Whose signature: the plan does not say.** The reader must refuse a file
   that is not signed by the user's own key. Anyone can seal to a public
   encryption key, so the slot proves nothing about who wrote the file.
   Finding 2.
4. **Can it pass for something else: no today, by an accident.** A memory has
   `updated` and no `id`, which is what the format says makes a profile.
   `readProfile` (`src/profile.ts:237`) refuses it only because its body is
   not UTF-8 (line 257). Finding 6. It cannot pass as an item: it has no `id`,
   `version` or `created`. A profile or an item cannot pass as a memory if the
   reader checks `type` and refuses `id` and `version`, which test 6 of the
   plan covers for `type` only.

#### 2. Keys

1. **Where each comes from: one secret, as today.** The encryption key pair
   is `encryptionOf(identity)` (`src/seal.ts:48`), derived with
   `nntp2 encrypt 1`. The plan should say that the memory is sealed to that
   derived key and never to the `encrypt` header of `profile.txt` on disk.
   The content key and the salt are random at each seal.
2. **One use each: yes for the keys made per seal.** The user's encryption
   key now opens two kinds of thing. What separates them is the label in the
   slot key. That is the usual way (the `info` of HKDF, RFC 5869, as HPKE in
   RFC 9180 uses it), and a person should confirm it: see "Needs a person".
3. **Own labels: yes, as far as the plan says.** Read in the plain way, the
   three texts are `nntp2 private memory commit 1`,
   `nntp2 private memory slot 1` and `nntp2 private memory post 1`. Each
   differs from every private-item label at its 15th byte (`m` against `c`,
   `s` or `p`), so no input after the label can make two of them equal. The
   plan does not write them out. Finding 5.
4. **Can two inputs join into the same bytes: no.** The string in place of the
   item key is `<public key>/private-memory.txt` then `updated`. The first
   part is always 83 bytes, so where the time starts is fixed, and the time
   is last. The label before it ends in `1` and the public key is 64 hex
   characters before the first `/`, which is the same argument as question 7
   of private-posts-review. What "the `updated` time" is as bytes is not
   said. Finding 5.

#### 3. Encryption

1. **One key, one text: yes.** Every seal makes a new content key and a new
   salt (item 5 of "The file", rule 2 of "When it is written"), and the slot
   key comes from a new encapsulation. A retry, an edit and a publish each
   seal from nothing. Two seals in the same second have the same `updated`
   and still different keys, because uniqueness rests on the random content
   key and not on the time. The build must call `seal` and never
   `Opened.again`, which keeps the content key (`src/seal.ts:242`).
2. **An upgrade: not said.** `updated` is in both keys, so a file cannot be
   brought forward by rewriting its headers. Finding 13.
3. **Do all readers see the same text: there is one reader.** `commit` does
   nothing here and costs 32 bytes. Keeping it is right, because it keeps one
   layout. The reader must refuse a `count` other than 1 (test 6).
4. **AES-GCM with a nonce of zeros** differs from NIST SP 800-38D, which asks
   for a nonce that is never repeated under a key. Here each key is used
   once, as for a private item.

#### 4. Randomness

Yes. The content key, the salt and the encapsulation all come from WebCrypto
inside `src/seal.ts`, and no caller can give any of them. That holds only if
the change to `src/seal.ts` adds no parameter for a key, a salt or a label.
Finding 7.

#### 5. Other people's keys

1. **In a slot: does not apply as written.** The one slot is to the user's
   own derived key, so no malformed or weak key from a profile is used.
2. **Someone else's key as author: applies.** A file signed by another key
   and sealed to the user's public encryption key opens. Finding 2.
3. **The wrong key file.** In the stage `wrong-key`, `identityOf` refuses, and
   the memory does not open. Rule 6 of "When it is written" would then
   replace it with an empty one. Finding 3.

#### 6. Bad input

1. **Refused without a crash, and without stopping the app: yes in intent.**
   Rule 6 says a file that does not open counts as missing. The reader of a
   connection never reads the file, so it cannot stop a feed.
2. **Cut short, too long:** the plan gives a least size and no greatest one,
   and does not say that the size is checked before anything is decrypted, as
   `partsOf` does. Finding 9.
3. **Given twice, out of order:** JSON with a name twice, a part of the wrong
   shape, a key such as `__proto__`. Not said. Finding 12.
4. **What "counts as missing" then does is the problem**, more than the
   refusing. Finding 3.

#### 7. The secret

1. **The secret and the private key:** unchanged. The private key stays a
   `CryptoKey` that cannot be extracted, and the plan adds no path for it.
2. **Opened text reaches a file in one place:** the browser keeps the look
   and the two themes (rule 4 of "Reading and changing it"). That is an
   exception to rule 9 of "Encryption" in keys-and-encryption, and the plan
   does not call it one. `memory show` prints all of it, to the terminal and
   to the page. Finding 11.
3. **Commits:** the message of each commit that holds the file is published.
   Finding 8.
4. **`nntp2-stopped`** is in git's own directory, was never published, and is
   deleted after the move. Nothing to find.

#### 8. What shows

1. From one file: that the user has a memory, when it was sealed to the
   second, and its size in steps of 10,240 bytes. One version is about
   11,800 bytes.
2. From the history of a git repository: every version, so every time the
   memory changed, and when a step of size was crossed.
3. **The plan promises more than that.** Rule 2 of "When it is written" says
   that someone outside cannot tell a publish that changed the memory from
   one that did not. Finding 1.
4. Docs item 2 lists what the README will say, and leaves out what an
   onlooker sees.

#### 9. For good

1. What can never change once the first memory is published: the path, the
   `type`, the three labels, the string in place of the item key, the layout
   of the body, the step of 10,240 bytes and the 4-byte length.
2. **No file in `test/formats/` pins any of it.** The plan's tests seal and
   open with the same code, so a change to a label passes them all.
   Finding 4.

#### The questions of private-posts-review

The plan uses the code of private posts, so these are the ones whose answer
it changes. The others stand as that review left them.

1. **6 and 7, joined inputs:** answered under "Keys" above. The grammar holds.
2. **9, every AES key encrypts one text:** two more keys, the memory's slot
   key and post key, each made once per seal. `again` must stay unused.
3. **13, who wrote it:** here the bytes are bound to the author by the
   signature alone. The slot binds them to nobody. Finding 2.
4. **16 and 17, whose slot:** there is one slot and it is the author's, which
   is no secret.
5. **18, padding not checked for zeros:** the plan should say the same for
   the memory, so that two readers agree.
6. **19, bounds:** `partsOf` refuses a size that is no power of two
   (`src/seal.ts:198`), so it must learn the new rule. Finding 7.

### Findings

#### 1. High: a git host shows every change to the memory, and when

1. **Where:** rules 1 and 2 of "When it is written".
2. **What happens:** rule 1 commits at every change. A push sends a commit
   with everything before it (`src/git.ts:1262`). So the history on the host
   has one commit for each fetch that brought something and each change of a
   preference, each with its time, and each file has its `updated`. Anyone
   who clones the repository in full reads them.
3. **What goes wrong:** rule 2 promises that someone outside cannot tell a
   publish that changed the memory from one that did not. They can: between
   two publishes there are either commits of this file alone or none. They
   also learn more than the promise is about: when the app ran, when someone
   the user follows had something new, and when the user changed a setting.
   A stop that comes seconds after a message in a group says which group was
   stopped. On a static host the promise holds, because it has no history.
4. **Recommended change:** write the sealed file to `me/` at each change and
   do not commit it. Commit it only in a publish, which seals it again as
   rule 2 says. Then there is one version per publish whatever happened in
   between, the promise holds, rule 4 is no longer needed, and the history
   grows by one version per publish and not by one per fetch. The plan must
   then say that a commit of other files leaves this one out.
5. **Otherwise:** keep rule 1, take the last sentence out of rule 2, and have
   the README say that anyone can see when the memory changed.

#### 2. Medium: nothing in the plan says the memory must be signed by the user

1. **Where:** "The file", items 2 to 4, and test 6.
2. **What happens:** the user's encryption key is public, in their profile.
   Brian can seal a memory to facetcounter-test's key, sign it as Brian, and
   derive both keys, since the path and the time are public too. If the
   reader checks the signature against the file's own `author` header and
   not against the user's key, the file verifies and opens.
3. **What goes wrong:** whoever serves the repository can give that file
   when the user sets nntp2 up again, which is scenario 54. The app then
   takes Brian's choices as the user's: what a pull does, whether Return
   sends, which questions are not asked, which groups are stopped.
4. **Recommended change:** add to "The file" a list of what is refused, in
   order: the signature under the user's own public key, with
   `readSigned(raw, publicKey)`; the path; `type`; no `id` or `version`; the
   size; `count` of 1; then opening. Add a test: a memory signed by Brian and
   sealed to facetcounter-test's key counts as missing.

#### 3. Medium: a memory that does not open is replaced by an empty one

1. **Where:** rule 6 of "When it is written".
2. **What happens:** the file is replaced "at the next change", and the next
   fetch that brings something is a change. Causes that are not damage: a
   newer copy of the app on another computer wrote it in a later `nntp2`
   version (`NewerFormat`); the key file is the wrong one; the encryption key
   was replaced, once that is built; a fault in a new release.
3. **What goes wrong:** the preferences, the stopped groups and the times are
   gone from the tree within minutes, and the newer copy of the app then
   reads the empty one. The old version is still in the history, and nothing
   tells the user so.
4. **Recommended change:** three cases in place of one. No file: make one. A
   file in a newer version, verified first: write nothing and say that nntp2
   has to be updated. A file signed by the user that does not open or breaks
   a rule: run with an empty memory, and replace the file only after the user
   has agreed. Add a test for each.

#### 4. Medium: no file in `test/formats/` pins the bytes

1. **Where:** "Tests", and "Docs and skills".
2. **What goes wrong:** every test in the plan seals and opens with the same
   code. A label, the padding or the key string can change in a later pull
   request with all tests passing, and a published memory stops opening,
   which finding 3 then turns into an empty one.
3. **Recommended change:** a `private-memory.txt` in `test/formats/1/`,
   signed with the RFC 8032 key that the other fixtures use, and a test in
   `test/formats.test.ts` that it opens to a known JSON. Add to "Docs and
   skills" that the `changing-the-format` skill names it.

#### 5. Medium: the labels and the key string are not written out

1. **Where:** item 4 of "The file".
2. **What goes wrong:** "say `private memory` where a private item's say
   `private`" and "then the `updated` time" can each be built two ways. The
   time is the one that matters: a reader that parses it and writes it again
   gets other bytes for `+02:00` or a fraction of a second, and the file does
   not open.
3. **Recommended change:** a table in the plan, to be copied into the format:
   the three labels in full, and the key string as
   `<public key>/private-memory.txt` then the value of the header, byte for
   byte as it is in the file, with nothing between. Say that the public key
   is the `author`, which is also the directory.

#### 6. Medium: a memory is told from a profile by one unrelated check

1. **Where:** item 2 of "The file", against "Profiles" in the format: "a
   signed file with no `id` or `version` header, which is what tells it apart
   from an item".
2. **What happens:** a memory has `nntp2`, `author`, `updated` and no `id`.
   `readProfile` ignores a header it does not know, so `type` does not stop
   it. It refuses the file at `src/profile.ts:257`, because random bytes are
   not UTF-8. That check is about the text of a bio.
3. **What goes wrong:** if that check ever goes, a memory is a valid profile
   with no handle, no connections, no `encrypt` and no `location`. It is
   sealed again at every publish, so its `updated` is always the newest, and
   a reader prefers the newest profile. Whoever serves the repository could
   put it at `profile.txt`, and nobody could write privately to the user.
   Apps already in use cannot be changed, so the file has to refuse itself.
   Also `forward` (`src/signed.ts:183`) calls anything without an `id` a
   profile, and would run a later profile changeset on a memory.
4. **Recommended change:** name the time something other than `updated`,
   such as `saved`. Every reader in use then refuses it as a profile, because
   `updated` is required once. Add a test that the fixture of finding 4 is
   refused by `readProfile` and by `readItem`, and say in the plan that
   `forward` gets a third kind, or that a memory does not go through it.

#### 7. Low: the plan does not say how `src/seal.ts` changes

1. **Where:** step 1, "using what `src/private.ts` and `src/seal.ts` already
   have".
2. **What goes wrong:** the labels and the padding are constants there, and
   `partsOf` refuses a size that is no power of two. So the file must change,
   and rule 3 of "Encryption" in keys-and-encryption says never to change
   what it writes or accepts. A parameter for a label or a size that a caller
   can set would be a way to break private posts.
3. **Recommended change:** say in step 1 that the two ways of sealing are two
   fixed sets of constants inside `src/seal.ts`, each behind its own exported
   function, that no caller passes a label, a size, a key or a salt, that
   `again` is not used for the memory, and that `test/private.test.ts` and
   the private post in `test/formats/1/` pass unchanged.

#### 8. Low: the commit message is published

1. **Where:** rules 1 and 2 of "When it is written".
2. **What goes wrong:** a message that says what changed, such as the name of
   a stopped group, publishes what the file hides.
3. **Recommended change:** one fixed message for every commit of this file,
   whatever the cause. With the change of finding 1 there is one such commit
   per publish.

#### 9. Low: the size has no greatest value and is not checked first

1. **Where:** item 6 of "The file".
2. **What goes wrong:** nothing bounds what a reader decrypts and parses. The
   size also says something: about 75 connections' times fill a step, and
   connections are public anyway, but the stopped groups and any later log
   are not, and the history shows when each step was crossed.
3. **Recommended change:** say that the reader checks, before it decrypts,
   that `sealed` is a tag and a whole number of steps, from 1 to a stated
   most. Say that it does not check the zeros, as for a private item. Say in
   the README that the size shows roughly how much is remembered.

#### 10. Low: an older memory can be served in place of the newest

1. **Where:** rule 5 of "When it is written".
2. **What goes wrong:** an older version is validly signed. Whoever serves
   the repository can give it when the user sets up again, and a stopped
   group is read again or a question is asked again. Rule 5 says what happens
   with a newer file and not with an older one.
3. **Recommended change:** when the app has opened a memory and the file on
   disk then has an earlier time, keep the later one and say so. For a fresh
   set-up nothing can be compared, so say in the README that the memory comes
   back as the host gives it.

#### 11. Low: where opened text goes is not all said

1. **Where:** rule 4 of "Reading and changing it", and item 8 of "The file".
2. **What goes wrong:** the copy of the look in the browser is opened text in
   a file, against rule 9 of "Encryption" in keys-and-encryption. It is
   harmless for a theme, and the next person to add a part may take it as
   leave to keep more. A leaked key opens every version for good, so each
   later part, such as a log or the earlier keys of connections, is a new
   decision about what is published for ever.
3. **Recommended change:** call the copy the one exception and say why. Say
   that no log or error holds a value given to `memory set`. Add to "What it
   holds" that a new part is added only by a plan that weighs item 8.

#### 12. Low: the JSON is not checked after it is opened

1. **Where:** item 3 of "What it holds".
2. **What goes wrong:** the JSON is the user's own, but from any version of
   the app. A part of the wrong shape, a name given twice, or a key such as
   `__proto__` among the connections can crash the reader or change an
   object it did not mean to.
3. **Recommended change:** say that each known part is checked when read,
   that one that fails counts as absent by itself and the others stay, and
   that what is not valid JSON or not an object is handled as finding 3
   says.

#### 13. Low: an upgrade of the format is not covered

1. **Where:** "The file", and step 9.
2. **What goes wrong:** the JSON has no version of its own, and `updated` is
   in both keys, so a memory cannot be brought forward as a profile is.
3. **Recommended change:** say that the outer `nntp2` is the version of what
   is inside, and that an upgrade opens the memory and seals it anew.

### What was reviewed

1. `plans/ready/private-memory.md` at `bf4fb48`: "The file" and "When it is
   written" above all, and the rest where it bears on them.
2. Against "Content repositories", "Signed files", "Private items",
   "Profiles", "Encryption keys", "Verifying" and "What a reader must
   tolerate" in `docs/format.md`, the keys-and-encryption skill, and
   `src/private.ts` and `src/seal.ts` whole.
3. Read to test a finding: `readSigned` and `forward` in `src/signed.ts`,
   `readProfile` in `src/profile.ts`, `verifyBytes`, `signedPaths` and
   `isOwnFile` in `src/tree.ts`, and `commit` and the push in `src/git.ts`.
4. Everything was read and nothing was run. There is no code for the plan.

### The threat model

The four attackers of private-posts-review, and three that the plan brings:

1. **Anyone.** Reads every public repository with its history, for ever.
   Promised: they learn that there is a memory, when it was sealed and its
   size in steps. Finding 1 shows they learn more.
2. **A reader.** The memory has none but its author. Does not apply.
3. **The author in bad faith.** The author is the only reader. Does not
   apply.
4. **Someone with a bad encryption key.** No key from a profile is used.
   Someone with their own good key and the user's public one is finding 2.
5. **Whoever serves the repository:** the git host, a static host, or someone
   between it and the user. They can give an older file, another file or
   none when the user sets up again. Promised: they cannot read it and
   cannot make one. Findings 2, 6 and 10.
6. **Someone who watches over time.** A case of "anyone" that the plan's
   rule 2 is about. Finding 1.
7. **Another copy of the user's own app,** older or newer. No attacker, and
   the likeliest source of a file that "breaks a rule". Finding 3.

Someone with the user's computer has the key file, and nothing is promised
against them.

### Needs a person who knows cryptography

1. **Sealing to oneself through a KEM.** The closest published construction
   is single-shot HPKE in base mode, RFC 9180, to one's own key. This differs
   from it in the key schedule, the commitment and the slot. It gives
   secrecy and nothing about who sealed, which is why finding 2 rests on the
   signature. A symmetric key from the secret, HKDF-SHA-256 (RFC 5869) with
   its own label and the salt, then AES-256-GCM, would also prove that the
   holder of the secret sealed it, would not rest on X25519 or ML-KEM
   (FIPS 203) at all, and would be 1,168 bytes smaller. It would be a second
   construction to keep, and would not follow a replaced encryption key. The
   review cannot settle which is better.
2. **One encryption key under two labels.** Whether separating private items
   and the memory by the `info` of the slot key alone is enough for this KEM.
3. **Many seals to one key.** A publish a day for years is thousands of
   encapsulations to the same public key, all kept. No limit is known to this
   review for `MLKEM768-X25519`, and it should be confirmed.
4. **The open questions of private-posts-review** marked (R): 1, 2, 5, 8 and
   10. The memory inherits each of them unchanged, and question 2 the most:
   if a later Node gives another key for the same seed, every memory stops
   opening, and finding 3 then empties it.
5. **The padding.** Steps of a fixed size have no published match that this
   review knows. Whether 10,240 bytes hides enough for what the memory will
   come to hold is a judgement about that content.
