# Share a place at the other hosts

After: shared-place

Let someone share a place at a host where a key is for a whole bucket, by making a
bucket for each guest in their account. [shared-place](../ready/shared-place.md) builds
Amazon S3 and Backblaze B2, where a key can be held to one folder, and this plan adds a
host to what it builds.

## What each host can do

Looked up on the web in December 2026, and not tried.

1. **Cloudflare R2.** A lasting key is for whole buckets. A key for one folder exists and
   runs out, so it is no code to keep. A bucket for each guest, each made public by
   itself.
2. **DigitalOcean Spaces.** A key is for whole buckets, and its API makes them. An account
   has at most 100 buckets and 200 keys.
3. **Google Cloud Storage.** An account for each guest, held to names with one beginning
   by a condition. Whether that holds for the kind of key the S3 protocol uses is not
   confirmed.
4. **Gcore.** No key for one bucket or one folder was found.
5. **bunny.net.** One key for each storage zone, so a zone for each guest.

## Open questions

1. Which of these anyone wants.
2. What `guest list` shows when each guest has a bucket, and how nntp2 tells the buckets
   of guests from the others in the account.
3. Whether the sign-in that makes buckets is the one `repository connect` already
   takes for that host.
