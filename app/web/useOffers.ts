import { useState } from "react";
import { offerHasTag } from "../../src/feed.ts";
import { removedNote } from "../../src/privacy.ts";
import type { OfferView } from "../types.ts";
import { sameItem } from "./itemKey.ts";
import { itemsIn } from "./itemsIn.ts";
import { lastError } from "./lastError.ts";
import { useFeed, useInterest, useSwitchOffer, useUninterest } from "./queries.ts";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { useFeedActions } from "./useFeedActions.ts";
import { type OffersShown, useOpenItem } from "./usePage.ts";

/**
 * The offers, and which of them show: those of one kind or with one tag when
 * `only` says so, those by the people chosen, and those that have ended only
 * when asked for. One that a link or a search opened shows whatever is chosen.
 */
export function useOffers(filter: ConnectionFilter, only: OffersShown) {
  const { data: feed, error } = useFeed();
  const [showsEnded, setShowsEnded] = useState(false);
  const open = useOpenItem();
  const { people } = filter;
  const offers = feed?.offers;
  const isOpen = (offer: OfferView) =>
    open !== undefined && Array.from(itemsIn([offer])).some(({ item }) => sameItem(item.key, open));
  /** Whether it is among those asked for, ended or not. */
  const fits = (offer: OfferView) =>
    (only.kind === undefined || offer.kind === only.kind) &&
    (only.tag === undefined || offerHasTag(offer, only.tag)) &&
    (people.size === 0 || people.has(offer.item.author));
  const isShown = (offer: OfferView) => (fits(offer) && (showsEnded || offer.state !== "ended")) || isOpen(offer);
  return {
    /** Every offer. One that does not show is hidden and not taken out, so that a reply being written to it stays. */
    offers,
    isShown,
    /** Whether none shows, once there is something to know. */
    none: offers !== undefined && !offers.some(isShown),
    /** Whether any that was asked for has ended. */
    someEnded: offers?.some((offer) => offer.state === "ended" && fits(offer)) ?? false,
    showsEnded,
    toggleEnded: () => setShowsEnded((now) => !now),
    error,
  };
}

/**
 * What can be done with an offer: all that can be with a post, the switch of
 * your own, and showing interest. The last two do nothing while another change
 * is being saved: their controls are not disabled then, and keep the focus.
 */
export function useOfferActions() {
  const { actions, notice, error, heading } = useFeedActions();
  const [said, setSaid] = useState<string>();
  const [change, interest, uninterest] = [useSwitchOffer(), useInterest(), useUninterest()];
  return {
    actions,
    /** What the last change has to say, by whichever came last. */
    notice: said ?? notice,
    error: error ?? lastError([change, interest, uninterest]),
    heading,
    /** Says whether an offer of yours can be had now. */
    setAvailable: ({ item }: OfferView, available: boolean) => {
      if (actions.busy) return;
      setSaid(undefined);
      change.mutate({ ref: item.key, available });
    },
    /** Says that you are interested, or takes it back. */
    toggleInterest: ({ item, interested }: OfferView) => {
      if (actions.busy) return;
      setSaid(undefined);
      if (interested?.mine) uninterest.mutate(item.key, { onSuccess: ({ sent }) => setSaid(removedNote(sent)) });
      else interest.mutate(item.key);
    },
  };
}

export type OfferActions = ReturnType<typeof useOfferActions>;
