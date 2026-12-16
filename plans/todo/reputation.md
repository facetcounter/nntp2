# Reputation

Let a reader judge a key it has never dealt with, from what the people it
already trusts say about that key. The first step is the `trust` field of a
connection, which says how far its owner knows and trusts the person:
[connection-qualifiers](../ready/connection-qualifiers.md).

A connection is already a public, signed statement: "I pull from this
key." With something about its quality, it becomes the raw material for
reputation, and nothing else is needed to carry it. A connection line
takes fields a reader does not know and tools keep them, as "Connections"
in the [format](../../docs/format.md) says.

Discoverability is then a kind of aggregation: to find someone worth
reading is to gather what is said about keys you do not have.

## What your own view cannot tell you

Gathering only from your own connections is not enough, and can mislead.
Someone can be honest with a person you know and have lied to a thousand
others, and nothing you pull shows it. What your circle says about a key
is a small sample, and one the key's owner can pick: behave well toward
the people who matter and badly toward the rest. A good word from a
connection is true and still tells you little.

So reputation needs information from beyond the keys you pull from, and
the hard part is how it reaches you:

1. The people who were lied to have to be able to say so somewhere, about
   a key they may not pull from.
2. You have to be able to find what was said about a key by people you
   have never heard of. A static host cannot answer "who has said anything
   about this key". Something has to gather it.
3. Whatever gathers it can leave things out. Each statement is signed, so
   it cannot make one up, but it can hide the thousand.
4. Statements from people you do not know have to count for something, or
   the thousand are ignored, and then many made-up keys can speak as
   loudly as many real people.

## Open questions

1. Whether the public `trust` field, five steps from 1 to 5, is enough, or
   separate facts are needed too, such as whether you checked their key with
   them and whether you would pass on what they write.
2. What it is worth when it is public. The person can see what you said of
   them, so people may only say kind things.
3. Whether it can be bad as well as good, and what a bad word about a key
   you do not pull from would be, since a connection is the only place to
   say anything.
4. Who gathers what is said from beyond your connections: aggregators
   that anyone can run and that publish what they found as signed content,
   your own reader walking outward, or both. With aggregators, how many
   you ask, so that one cannot hide things, and how you check one.
5. How much a statement from a stranger counts, when counting it lets
   made-up keys in and ignoring it hides the thousand.
6. How a reader combines what it gathers into something a person can read,
   and whether it shows what it could not see.
7. What it shows an onlooker: [signal](signal.md).
8. How it sits with `type`, which today says only `pull`.
