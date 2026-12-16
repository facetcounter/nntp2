# When someone in a group publishes somewhere else

The app records where a person in one of your groups publishes when it first
sees them, if you do not follow them, and reads them there from then on. When a
later message gives another address for them, the app should respond in some
way. Today it does nothing, so you stop getting the messages of someone who
moved, unless you add them as a connection.

## Open questions

1. What the response is: to say so on the group, to ask before reading the new
   address, or to follow it without asking. A new address is a new place that
   the user's computer calls.
2. Whose word counts. The person's own message is signed by them, but it is in
   their repository, so it is seen only if they also publish it at the old
   address. Anyone else in the group could give a false address.
3. Whether a connection who changes the address in their own profile counts as
   saying so. With the `location` header that
   [moving to another host](../ready/move-host.md) adds, a person says in their
   own signed profile where they publish now, and a copy read at the old address
   would have it.
4. Whether this and [moving to another host](../ready/move-host.md) get one answer, for
   connections and for people in a group alike.
