# Encryption diagrams

## Goal

A visitor to the site can work through each common use of the cryptography
as a diagram, one step at a time: the author on the left, the reader or the
audience on the right, and between them what is worked out and what is
handed over. The first four are signing a post, reading a signed post,
making a private post and reading one. It is the picture that
[encryption-explainers](../todo/encryption-explainers.md) asks about in its
second open question, for the site only. Nothing here is in the app.

## Design

The facts are in "Signed files", "Private items", "Encryption keys" and
"Verifying" in [docs/format.md](../../format.md), and in the
[keys-and-encryption skill](../../../.claude/skills/keys-and-encryption/SKILL.md).
The page tells them again and adds none, as the
[site skill](../../../.claude/skills/site/SKILL.md) requires.

### The page

1. A new page, `site/flows.html`, with the title "Step by step". The
   cryptography page links to it under "Which key does what, and when" and
   in "The exact rules". It is not in the menu, which has six pages already.
2. The page's own words are short: what the diagram is, and the limits that
   every scenario shares. The diagram is one React component,
   `site/Flows.tsx`, and its content is data in `site/flows.ts`, with no
   React and no DOM, so that `npm test` can check it.

### The diagram

1. **Scenarios across the top.** One button for each scenario, as on the
   cryptography page. Choosing one puts the diagram back to its start with
   that scenario, and writes `#<id>` in the address, so that a link can open
   one.
2. **Three columns.** The author is always on the left, in the author's
   colour. The right is "Reader" when one person reads and "Audience" when
   several do, each person in their own colour. The centre is what happens
   between them.
3. **One row for each step.** A step that is done stays on the page as a
   row. The next step shows as a button in the column of whoever does it,
   and there is only ever one such button. Beside the button are the
   cryptographic elements that the step will use, as chips: a private key in
   `--secret`, a public key in `--public`, and each other kind in one colour
   of its own, taken from `:root`.
4. **The centre of a row** fills in when its step is done. It says what
   operation was done, in one line, shows what it made, and shows what
   crossed from one side to the other with an arrow in that direction. A
   step that hands nothing over has no arrow. The host is drawn in the
   centre, because a file crosses by way of it and it is trusted for
   nothing.
5. **Back and Start again** are below the diagram. Back takes off the last
   row.
6. **A glossary.** Each technical term is underlined with dots wherever it
   shows. Pointing at it, or moving the focus to it, shows its definition in
   a tooltip, and pressing it does the same on a touch screen. The terms are
   one list in `site/flows.ts`, and the page also shows the whole list under
   the diagram, so that it reads with scripts off.
7. **"How this works".** A step whose operation does not fit its row has a
   button in the centre that opens a `dialog` with `showModal()`. It holds a
   small diagram of that one operation and a few sentences. Four steps have
   one. They are marked "modal" below.
8. **What is real.** In the two signing scenarios the keys, the file and
   the signature are real, made in the page with `src/keys.ts` and
   `src/item.ts`, as `site/Keys.tsx` does. In the two private scenarios
   the values are drawn and not computed: each shows its name and its size.
   `src/seal.ts` does not hand out a content key or a slot key, and must not
   be given a way to, and not every browser has `MLKEM768-X25519`.
9. **On a narrow screen** the three columns become one, and each row says
   who acts.
10. It follows "How it is built" in the site skill: one look, relative
    addresses, nothing loaded from elsewhere, a `role="status"` element that
    says what each step did, and small motion only.

### The scenarios

The author is Brian. One reader is Phil. An audience is Phil and
`facetcounter-test`. "Uses" is what shows beside the button.

**1. Sign a post**, `#sign`. Author and reader.

| # | Who | Button | Uses | The centre shows |
|---|-----|--------|------|------------------|
| 1 | Author | Write the post | Brian's public key | The file with no signature yet: the headers `nntp2`, `author`, `id`, `version`, `created`, then a blank line and the words. `author` is the public key. |
| 2 | Author | Sign it | Brian's private key | Ed25519 signs the signed bytes: every byte after the first line. The signature, 128 characters, becomes the first line. Modal: the file with the signed bytes marked, and why no rebuilt copy is ever signed. |
| 3 | Author | Publish | Nothing. The private key is not used | The file crosses to the host, at `<public key>/<id>/<version>.txt`. The limit beside it: publishing is permanent, and the file verifies in every copy. |

**2. Read a signed post**, `#read`. Author and reader.

| # | Who | Button | Uses | The centre shows |
|---|-----|--------|------|------------------|
| 1 | Author | Give your connection line | Brian's public key | The line crosses, from the person and not from the host. It holds the public key and the location. |
| 2 | Reader | Add the connection | Brian's public key | Phil's profile now records the key, and Phil signs it with his own private key. From here the location is held to that key. |
| 3 | Reader | Fetch | The location | The signed file crosses from the host. Phil's keys are not used. |
| 4 | Reader | Check the signature | Brian's public key, the signature | Ed25519 checks the signature against every signed byte. It takes the file and the key, and no server is asked. Modal: everything a reader checks, from "Verifying", in order, with the signature first. |
| 5 | Reader | Show it | Nothing | The post shows under the name Phil's connection gives. Beside it, a switch: "The host changed one letter". With it on, step 4 fails and step 5 shows nothing at all, because a file that fails is treated as missing. |

What the signature does not show is under the diagram: who is behind the
key, the time, and what was there before.

**3. Make a private post**, `#private`. Author and audience.

| # | Who | Button | Uses | The centre shows |
|---|-----|--------|------|------------------|
| 1 | Audience | Publish an encryption key | Each reader's private key | HKDF-SHA-256 makes a second key pair from the private key, `MLKEM768-X25519`. Its public half goes in the `encrypt` header of the reader's signed profile, which crosses to the author. Modal: one private key, two key pairs, and why they are separate. |
| 2 | Author | Choose who can read | Each reader's public key, each reader's encryption key | Brian checks each profile's signature with the public key from his connection, and takes the encryption key from it. He is always a reader himself. |
| 3 | Author | Write the inner post | Each reader's public key | The inner item: its type, title and words, and a `to` header for each reader but the author. It is padded with zeros to the next power of two, and to 1,024 bytes at least. |
| 4 | Author | Seal the post | A new content key, a new salt | The content key is 32 random bytes. HKDF-SHA-256 of it, with the salt, gives the post key. AES-256-GCM encrypts the padded inner item with the post key. `commit` is SHA-256 of the content key. Modal: content key, salt, post key and commit, and why each key encrypts one thing. |
| 5 | Author | Make a slot for each reader | The content key, each reader's encryption key, Brian's own | For each reader, encapsulation to their encryption key gives 1,120 bytes and a shared secret. HKDF-SHA-256 of the secret gives a slot key, which encrypts the content key. The slots go in random order, and none says whose it is. Modal: one slot, from encryption key to 1,168 bytes. |
| 6 | Author | Sign it | Brian's private key | The outer item: `type: application/x-nntp2-private`, and a body of `commit`, `count`, the slots, the salt and the sealed post. Ed25519 signs it as it signs any file. |
| 7 | Author | Publish | Nothing | The file crosses to the host. The centre shows what anyone can see: who published, when, the size to the nearest power of two, and how many slots. |

**4. Read a private post**, `#read-private`. Author and audience. Phil
acts, and `facetcounter-test` is drawn doing the same.

| # | Who | Button | Uses | The centre shows |
|---|-----|--------|------|------------------|
| 1 | Reader | Fetch and check the signature | Brian's public key | As in scenario 2, with a link to it. The signature is checked before anything else in the file is used. |
| 2 | Reader | Get your decryption key | Phil's private key | HKDF-SHA-256 makes the private half of his encryption key again. It stays on his machine, and the app's page in the browser never has it. |
| 3 | Reader | Try every slot | Phil's decryption key, the slots | Decapsulation of each slot gives a shared secret, then a slot key. One slot opens and gives the content key. The others give a key that decrypts nothing, which is no error. With no slot for him, the post is left out and no placeholder shows. Modal: the slot diagram of scenario 3, run the other way. |
| 4 | Reader | Check the commit | The content key, `commit` | SHA-256 of the content key has to be `commit`. Otherwise an author could show different words to different readers. |
| 5 | Reader | Open the post | The content key, the salt | HKDF-SHA-256 gives the post key, and AES-256-GCM decrypts the sealed post. The padding comes off. |
| 6 | Reader | Show it | Nothing | The post shows, with whom Brian says it is for. That list is his word, because a slot has no name on it. The opened words are kept in memory and never written to a file. |

Under scenarios 3 and 4 are the limits: the post stays public for good, a
reader's private key that leaks opens everything ever sealed to it, a reader
can copy what they read, and nobody who knows cryptography has reviewed it
yet. The leaked private key carries the supernova, as rule 9 of the site
skill says.

### The glossary

Private key, public key, key pair, signature, Ed25519, signed bytes,
connection line, profile, hash, SHA-256, encryption key, `MLKEM768-X25519`,
encapsulation, shared secret, HKDF-SHA-256, AES-256-GCM, content key, post
key, salt, nonce, slot, slot key, commit, padding, item key. Each definition
is one or two sentences in the page's words, and "private key" is never
"secret key".

## Steps

1. `site/flows.ts`: the scenarios, their steps, the elements and the
   glossary, as data. Then the function that gives the rows to draw for a
   scenario and a number of steps done.
2. `site/flows-signing.ts`: the real file and signature for scenarios 1 and
   2, through `site/signing.ts`, and the check with one letter changed.
3. `site/Flows.tsx`: the columns, the rows, the chips, Back and Start again.
4. The tooltip for a term, and the list under the diagram.
5. The `dialog`, and the four small diagrams, drawn as inline SVG.
6. `site/flows.html` and `site/flows-page.tsx`. Add the page to `PAGES` in
   `scripts/site.ts`, link it from `site/cryptography.html`, and add the
   styles to `site/style.css`.
7. Give this plan a heading in `THEMES` in `site/roadmap.ts`: "Privacy".

## Tests

1. Every scenario has an author step or a reader step for each row, and
   every step names who does it, a button and what the centre shows.
2. Every element a step uses is one the scenario has made or been given by
   an earlier step, so no step uses a key that nobody has yet.
3. Every term marked in a step is in the glossary, and every glossary term
   is used.
4. The file signed in scenario 1 verifies with `readItem`, and the same file
   with one letter changed does not.
5. No step text says "secret key", and the page passes the checks of
   `test/site.test.ts`: relative addresses and nothing loaded from elsewhere.

## Docs and skills

1. The site skill: nine pages, what this one is, and a line under "When
   something else changes" that `site/flows.ts` changes when signing,
   verifying or "Private items" does.
2. [encryption-explainers](../todo/encryption-explainers.md): its last
   paragraph names this page, and its second open question is answered for
   the site.
3. "The site" in the README, if it lists the pages.

## Done when

`npm run site` serves `flows.html`, each of the four scenarios can be
stepped through to its end and back, each scenario button starts it again,
every term shows its definition with the pointer and with the keyboard, each
"How this works" opens and closes, and `npm run check` passes.

## Result

Built as planned: `site/flows.html`, `site/flows.ts`, `site/Flows.tsx` and
`site/flows-page.tsx`, with styles in `site/style.css`, the page in `PAGES`
in `scripts/site.ts`, two links from `site/cryptography.html`, a heading in
`site/roadmap.ts`, and four tests in `test/site.test.ts`. The site skill,
the README and the encryption-explainers stub name the page.

What differs from the plan:

1. There is no `site/flows-signing.ts`. `site/signing.ts` already signs a
   post and checks a copy, so the diagram uses it, and `oneLetterChanged` in
   `site/flows.ts` is the only new part.
2. The small diagrams in the dialogs are boxes and arrows in HTML, drawn from
   data in `site/flows.ts`, and not inline SVG. Their words can then carry
   the glossary, and a test reads them.
3. There are six dialogs and not four. "What a reader checks" is a list, and
   trying a slot has its own diagram instead of the author's run backwards.
4. The glossary has "decryption key" as well, 26 terms in all.
5. The glossary under the diagram is written in `site/flows.html` itself, so
   it reads with scripts off. A test holds it to `GLOSSARY`.
6. A step that draws on something random shows it beside the button as
   "new", such as the content key and the salt.
7. The diagram is a stage that stays where it is, and not rows that add up
   down the page as "The diagram" above says. The user asked for that after
   seeing the rows. Each side is a figure with the keys it holds, and under
   it a place for its button, which is there on the side whose turn it is.
   The middle is drawn again in place for each step: the host on the way
   between the two sides, what crosses and in which direction, then what
   goes in, the operation and what comes out. Dots count the steps. A whole
   file scrolls inside its box, so that the picture keeps its size. In the
   scenario about making a private post the author's side still grows by a
   few lines as he gains keys.
8. The switch "changed one letter" is on the host, from the step that
   fetches through it.
9. The diagrams say nothing of a host, publishing or fetching, though the
   tables above have a step for each. nntp2 has no server, so the page keeps
   to files and keys: a step shows what one side has from the other, and not
   how it got there. A test holds the scenarios to that. Signing a post has
   two steps, reading one four, and making a private post six. The switch is
   "Change one letter of Phil's copy", and item 8 no longer holds.
10. There are five scenarios, and not the four above. The user asked for
    signing and reading to be one, for making and reading a private post to
    be one, and for three more: acknowledging a post, a chat, and a vote.
    Their facts are in "Acknowledgements", "Messages" and "Votes" in the
    format. The steps that scenarios share are written once in
    `site/flows.ts`.
11. Each person has a bubble over their head with what they think they are
    doing, such as "I'm posting something." A step can set it for the one
    who acts, and it stays through the steps that the app does for them.
12. A thought changes when its person acts, and not only between
    stretches of steps: "I'm writing a post.", "I'm pressing Publish.", "I
    published it. Now I wait.", "I'm opening my feed.", "I'm reading Brian's
    post." A step has the thought for when it is theirs to press, and one
    for when it is done. These are the person's own words, so they say
    "publish", which the rest of the diagram does not.
13. Each person is an outline of a head and shoulders in their own colour,
    in a frame with a little shadow inside it. A neon figure and figures
    with hats were tried, and the user chose plain line art.
14. The first scenario starts with each person making an identity, and then
    with the connection. The others start with the identities made and the
    connections added, and its introduction says so.
15. Adding an encryption key to a profile is not a step. The app does it
    whenever it signs a profile, so nobody meets it. The step where the
    author chooses who can read says where the key comes from, and has the
    dialog about the two key pairs.
16. The signed post and the private post each end with a reply: Phil writes
    and signs one, and Brian reads it. In the first, Phil gives Brian his
    line as well, because Brian has to have Phil's key to read the reply.
    A reply to the private post is sealed to the same readers, with its
    `ref` inside.
17. Nothing in the diagrams is real, though "What is real" above says the
    signing scenarios would be. The user asked for a visual demo. The page
    makes no key and signs nothing, the switch only draws what a changed
    copy leads to, and the section "What is real here" is gone.
18. The first scenario is "Identity", and it is the only one where keys
    change hands: each person makes an identity, the app signs a profile
    with an encryption key in it, and each gives the other a connection
    line. Each ends with the other's public key and encryption key. The
    signed post starts at the writing, and choosing who can read a private
    post no longer shows a key being taken from a profile. A test holds the
    other scenarios to that.
19. The cryptography is three pages that name each other: what a key pair
    is and what holding one means, in `site/cryptography.html`, then the
    diagrams, then `site/cryptography-more.html`, which has the breakdown
    by what a user does, the three questions, the second key and the links
    to the exact rules. Links that name one part of the breakdown go to the
    third page.
20. The links to the exact rules are not a section of the third page, as
    item 19 says. They are one small strip at the foot of each of the three
    pages.
21. The three pages name each other in a second row of the header, as tabs, and not in a row under each heading.
    The row stays at the top of the page with the menu.
22. The tabs are "Intro: key pair", "Interactive diagrams" and "The
    details", and the page of diagrams has no heading to see and one line
    above the diagram.
