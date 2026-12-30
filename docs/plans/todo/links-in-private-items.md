# Links in private items

A private post, a private reply or a message can link to another item, and a
link can name a private item. [item-links](../done/item-links.md) allows
neither: a link is in a public item and names a public one. So a message
about an offer can only give its title.

## Decided

1. A link to a private item works only from an item that is private too, and
   only when the people who can read the one with the link can read the one
   it names.

## Open questions

1. How a tool checks that, when it writes. It knows who can read the item it
   writes. It knows who can read the other only when its user wrote that
   one, since nobody else learns the list.
2. What someone sees who can read the item with the link and not the one it
   names: a placeholder, as for any item that does not open.
3. Whether a private item can link to a public one with no further rule. The
   link is sealed with the body, so it tells nobody anything, but "Try to
   fetch" from it tells a host that someone was sent that link.
4. Whether "Message" on an [offer](../done/offers.md) then puts a link to
   the offer in the box, in place of its title.
5. Whether a public item may ever name a private one, for the people who can
   open it.
6. The user asked on 2026-12-29 that anything can be linked from a message:
   an item of any kind, public or private. Whether that changes what is
   decided above, so that the author may put in a link to an item the other
   person cannot open, who then gets the placeholder of question 2, or
   whether the finder in a message offers only what the other person can
   open.
