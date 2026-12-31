# Publish with no setup

Let someone publish on their first day without first getting a place to publish to.
Today a publisher needs an account on a git host or a bucket on a static host, and has to
connect it. Most people have neither, and will not get one to try something they do not
know yet. Someone has to hold the files where others can fetch them while the author's
device is off, so the question is who that is when the author has arranged nothing.

## Decided

A new user is not left to read and write locally until they choose a place. Someone who
cannot publish and is read by nobody cannot see what nntp2 is, and takes away a wrong
idea of it. Whatever this plan builds, a person publishes and is read on the first day.

## Ways it could go

1. **A host that the project runs.** A new user publishes to it at once, under their
   public key, and moves to a place of their own later, as the
   [moving skill](../../../.claude/skills/moving/SKILL.md) says. It is the only way that
   asks nothing of anyone. The project then pays for it, sees who fetches what, has to
   answer for what is published there, and has a server, which nntp2 has not had.
2. **A place that a friend shares.** Someone who has a place lets the people they invite
   publish into it. Every item is signed and a host is trusted only to store and serve,
   so the format allows it. The friend carries the cost and can remove what is there.
   Someone who arrives with no friend has nothing. It has a plan of its own:
   [shared-place](shared-place.md).
3. **An account they already have.** One sign-in makes the place, as
   [connect-an-account](../done/connect-an-account.md) does for Amazon S3, Gcore and
   DigitalOcean. Few people outside the trade have such an account. The storage that
   comes with an account most people have does not do it: see below.
4. **From device to device.** Devices pass content to each other when both are on. It
   needs no host, and a post reaches nobody while its author is off.

## Storage that people already have

Looked up on the web in December 2026, and not tried. None of it is a place to publish.

1. **Google Drive.** An app can sign in, write files and share them with anyone: the
   `drive.file` permission is one Google does not count as sensitive. Fetching is what
   fails. A shared file is limited in how often it is fetched, by a number Google does
   not publish, and is then refused for about a day. A file over 100 MB gets a page of
   warning in place of its bytes. A file has an id and no path, where a static place is
   a base address and a path.
2. **iCloud.** Apple gives no way for an app to put a file in someone's iCloud Drive and
   share it with everyone. Only the person can make such a link, by hand. CloudKit has a
   database anyone can read, but it is the app's own, under the project's Apple
   developer account, so it is a host that the project runs.
3. **Dropbox.** It serves shared links to anyone, and says its limit: 20 GB and 100,000
   downloads a day on a free account, and then sharing is paused for a day. Whether an
   app can make the links, and whether a file is reached by a path, was not looked up.
4. **OneDrive.** An app can make a link that anyone can open. Whether a program can then
   fetch the file with no sign-in is not confirmed for a personal account, and the
   address for the bytes runs out.

## Open questions

1. Whether the project may run a host at all. [ethics](ethics.md) and
   [funding](funding.md) both bear on it.
2. If it does, whether the host is for a start only, with a limit in time or size after
   which a person moves, and what happens to someone who does not.
3. What a shared place gives each person: a folder under their public key, a limit, and
   what the owner can and cannot do to it.
4. How an invitation carries the right to publish into a shared place, and whether
   [share-connection](share-connection.md) is where it is given.
5. What stops a flood or unlawful content at a place that takes anyone:
   [post-floods](post-floods.md).
6. Whether Dropbox is worth trying as a place for a start, given its limit, and what a
   reader is shown when the limit is reached.
