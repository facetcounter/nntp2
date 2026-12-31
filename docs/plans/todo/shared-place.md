# A place that a friend shares

Let someone who has a bucket give the people they know a code, and let each of them
publish into that bucket with the code and nothing else. Phil has a bucket and sends Brian
a code. Brian pastes it when he sets up, and publishes at once, with no account anywhere.
It is one answer to [publish-without-setup](publish-without-setup.md), for those who
arrive through someone they know.

## Direction

1. The code is a key for the bucket that can write in one place only, packed with the
   address of that place into one line of text. The one who shares makes it, and the one
   who receives it pastes it, as [paste-a-secret](../done/paste-a-secret.md) takes a
   secret. Their place is then a static place like any other, and nobody who reads them
   needs anything new.
2. No server takes part. A small function in front of the bucket, which would check an
   invitation signed with an nntp2 key and hold each person to a size, is a later step,
   for when a place is shared with more people than its owner would trust.
3. Whoever has a bucket can share it, and not only the user of this project.
4. nntp2 makes the key for the one who shares, with a sign-in that is used for that one
   action and not kept. Publishing still needs a key that lasts, and making keys is a
   larger right than publishing, so the two are not the same sign-in.
5. A person leaves a shared place by moving, as the
   [moving skill](../../../.claude/skills/moving/SKILL.md) says.

## What each host can do

Looked up on the web in December 2026, and not tried. Where a host limits a key to a
whole bucket, each person gets a bucket of their own in the sharer's account.

1. **Amazon S3.** A key for one folder of a bucket. It is a user of its own, with a
   policy for that folder. The one who shares signs in as a role that may make such users
   and nothing else: only under one path, and only with a boundary that allows writing to
   that bucket. Without the two limits the role could give a user any right.
2. **Backblaze B2.** A key for one bucket and one beginning of a file name, made through
   its API by a key that may make keys. The nearest fit, with the least to set up.
3. **Cloudflare R2.** A lasting key is for whole buckets. A key for one folder exists and
   runs out, so it is no code to keep. A bucket for each person, each made public by
   itself.
4. **DigitalOcean Spaces.** A key is for whole buckets, and its API makes them. An account
   has at most 100 buckets and 200 keys.
5. **Google Cloud Storage.** An account for each person, held to names with one beginning
   by a condition. Whether that holds for the kind of key the S3 protocol uses is not
   confirmed.
6. **Gcore.** No key for one bucket or one folder was found.
7. **bunny.net.** One key for each storage zone, so a zone for each person.

## What the one who shares takes on

1. The cost of what is stored and fetched. A bucket cannot hold one folder to a size, so
   a person with a code can fill it.
2. Being the host of these people: seeing who fetches what, and being able to remove it.
3. Whatever is published there is public in their account, under their name with the host.

## Open questions

1. Which host comes first. Amazon S3 is what the user has. Backblaze B2 needs the least.
2. Whether a folder for each person or a bucket for each person is the rule everywhere,
   or each host does what it can.
3. Whether a code is tied to one public key, and how, when the bucket itself cannot check
   a signature. Nothing stops a person from passing a code on.
4. What a leaked code costs. Its holder can remove or replace that person's files and
   cannot sign as them. What the person and their readers then see.
5. How the one who shares sees whom they invited and how much each one keeps there, and
   takes a person out. What that person is told, and how long they have to move.
6. How the sign-in for making keys is taken: from the shell that nntp2 runs in, or from a
   profile of the host's own tool. `src/signins.ts` refuses a sign-in that runs out, which
   is right for publishing and not for this.
7. Whether nntp2 makes the role and its limits the first time, or the README gives them
   to paste.
8. What tells a person that their place is a shared one, and whose.
9. Whether [static-ghosts](static-ghosts.md) or anything else that reads a static place
   assumes one person for each bucket.
