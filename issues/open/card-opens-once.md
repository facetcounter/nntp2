# A card or a link opens its item only once

Level: medium
Confirmed: no

## Where

`useOpened` in `app/web/useOpened.ts`; `app/web/ItemCard.tsx`.

## What happens

Pressing a card, or a link to an item in a sentence, puts the item in the
address, scrolls to it and gives it the focus. The address stays while the feed
shows. Pressing the same card again leaves the address as it is, so nothing
scrolls and the focus does not move.

## How to see it

1. Press the card of a post that is in the feed. The post is scrolled to.
2. Scroll back to the card without opening anything else, and press it again.

## What should happen

Each press scrolls to the item and gives it the focus.
