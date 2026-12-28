# Encryption explainers

Explain to the person using the app how the cryptography works, in terms
of what the feature in front of them does. Each explainer starts from
something the user sees or does, and says which idea is behind it and what
follows from it: why a post shows as theirs, why a lost key cannot be
reset, what a private post hides and what it does not.

The facts are in the
[keys-and-encryption skill](../../../.claude/skills/keys-and-encryption/SKILL.md)
and in [private-posts](private-posts.md), written for someone who
builds it. These are for someone who uses it.

A first list, each tied to what the user meets:

| What the user sees or does | The idea behind it |
|----------------------------|--------------------|
| "Create a new identity", and no password reset | A key pair: the secret makes signatures, and the public key is who you are |
| A post shows under a name, and a tampered one shows as missing | A signature, checked with the author's public key and nothing else |
| The connection line has a key in it, and the app warns if a location shows another | Trusting a key once, from the person, and holding the location to it |
| A stranger's handle is not shown | A handle proves nothing. A key does |
| "Publishing is permanent" | A signed file stays valid in every copy, whoever holds it |
| Choosing who can read a private post | Encrypting once with a random key, and that key once for each reader |
| The app says whom the author says a private post is for | Slots have no names on them, so who else can read it is the author's word |
| Upgrading old private posts keeps their readers | The same content key, with a new salt, so the slots stay as they are |
| Choosing different readers from now on: [group-keys](../todo/group-keys.md) | A new key locks what comes next, and nothing takes back what they could read |
| Others can see that a private post exists, when, and how large | What encryption hides and what it leaves in view |
| Someone must sign their profile again before you can choose them | A separate key for encryption, published in the profile |
| A vote is for good, and people sign the result: [group-votes](group-votes.md) | A signature proves what someone voted, and not when |

The one about votes has to say what can be cheated, and whether it shows:

1. **Nobody can change a vote or make one up.** Each carries its voter's own
   signature of the choice.
2. **Leaving out a vote shows, and may not be provable.** More than half of the
   voters can sign a result without it. Everyone who fetches the vote sees that
   it is missing. If someone listed it as seen when they voted, that proves it
   was there. If nobody did, they can say it never reached them, and that may be
   true.
3. **A late vote may not show.** Anyone can put an earlier date on a vote, and
   the others may sign it in good faith. It looks like an honest vote that was
   slow to arrive.
4. **Why nothing more is done.** Two things would make both easier to see:
   keeping each person's earlier signatures of a result, and a warning about a
   vote that was not there at a fetch after voting ended. We decided that they
   are too much for now. Only a clock that someone outside the group vouches for
   would close the gap.

The site has a first form of these, as pages: `site/contexts.ts` holds one
explanation for each thing a user does, and `site/cryptography-more.html`
shows them. The overview has three more, as steps to work through, in
`site/Keys.tsx`. `site/flows.html` has six as diagrams, with a step for
each thing an author or a reader does:
[encryption-diagrams](encryption-diagrams.md). Nothing is in the app
yet.

## Open questions

1. Whether they are also shown beside the feature in the app, such as
   behind a "How does this work?" link, from the same source as the site's.
2. How long each is, and whether it has a picture. The site has pictures
   for four of them.
3. Who checks them against the code when the code changes. A wrong
   explainer is worse than none, because the user decides what to trust
   from it.
4. Whether they are translated with the rest of the app:
   [localization](../todo/localization.md).
5. Whether the ones about signing are written now, and the ones about
   private posts with that feature.

## Result

The explainers are on the site, and the user decided on 2026-12-28 that this
finishes them for version 1.

1. `site/contexts.ts` holds one explanation for each thing a user does, and
   `site/cryptography-more.html` shows them.
2. `site/Keys.tsx` has three more, as steps to work through, on
   `site/cryptography.html`.
3. `site/flows.html` has six as diagrams:
   [encryption-diagrams](encryption-diagrams.md).

What differs from the plan:

1. Nothing is shown in the app. The first open question is left to
   [explainers-in-the-app](../todo/explainers-in-the-app.md).
2. The second open question is answered for the site: each has the length
   its page gives it, and six have a diagram.
3. The third, fourth and fifth open questions were not answered. The ones
   about signing and the ones about private posts are both written.
