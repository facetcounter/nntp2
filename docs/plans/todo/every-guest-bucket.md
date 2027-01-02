# See every bucket you host guests in, before any sign-in

Someone who hosts guests in more than one bucket, in more than one account or at both
Amazon S3 and Backblaze B2, opens "Content hosting for guests" and sees all of them at
once, each with its guests, before signing in anywhere. A "Test" beside each bucket signs
in there, and what can be done to the bucket and its guests appears once the test works.
Today the panel remembers one bucket and shows nothing of it until after a sign-in, so
the user has to know which account to sign in to before the app tells them anything.

## What the user saw

The user approved this mockup on 2027-01-01:
https://claude.ai/artifact/N11vqf4sMZtZ92ch69RHua

1. The panel opens on a list of buckets from the private memory. Each header has the
   bucket, the host, the region, which sign-in it takes (a profile at Amazon, or a pasted
   key) and how many guests it has. Nothing has asked a host yet.
2. A header opens to the guests as they were remembered: the label, the folder and when
   the code was made, under a line that says when that was last seen. No guest has a
   control.
3. Each header has "not tested" and `[Test]`. With a profile at Amazon, one press signs
   in. With no profile it opens the two boxes for a key under that header, with the one
   filled button, "Test the sign-in".
4. After a test that works the header says "works as" and who is signed in, with
   `[Forget the sign-in]`. The bucket gains `[New guest]`, `[Ask for sizes]` and
   `[Show me the commands instead]`. Each guest gains `[Stop]`, or `[New code]` and
   `[Remove files]` when its code has ended. The public keys, the sizes and the warning
   that a code may have been passed on show only then, because only the host knows them.
5. Under the list are `[Host guests in another bucket]`, which is today's sign-in and
   list of buckets, and `[Forget every sign-in]`.
6. More than one bucket can be signed in at once. Each sign-in lasts until the page
   closes, and is kept nowhere, as now.

## What it changes

[guests-in-any-bucket](../done/guests-in-any-bucket.md) is what is built.

1. The private memory has one `guest-bucket`. It becomes a list, each with `host`,
   `bucket`, `region` and `signIn`, and an older memory with the one value still reads.
2. The guests of each bucket are remembered too: `folder`, `label` and `made`, and when
   the host was last asked. Today they are only read from the host.
3. `useGuests` holds one sign-in and one list. It holds one of each for every bucket.
4. A verb of `guest` on the command line that names no bucket takes the remembered one.
   With several it has to be told which.

## Open questions

The user has not answered these. What the mockup assumes is in brackets.

1. Whether the labels and folders of guests may go in the private memory. Without them a
   bucket can open to its guests only after its test. (They may.)
2. What a test that fails leaves beside the header: a message with `[Test]` again, or the
   boxes for another key. (Not drawn.)
3. Whether the panel says so when the host's list differs from what was remembered, such
   as a guest that was added from another computer. (The host's list replaces it, and
   nothing is said.)
4. What takes a bucket off the list: a control, or only having no guests left.
5. Which bucket a verb of `guest` takes on the command line when several are remembered
   and none is named.
