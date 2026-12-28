import { comingEvents, eventsStay } from "../../src/events.ts";
import { gathersInterest, knownKind, OFFER_KINDS, type OfferKind, offerTitleProblem } from "../../src/offers.ts";
import type { OfferView } from "../types.ts";
import { day } from "./common.tsx";
import { Dates } from "./Dates.tsx";
import { thenToTop } from "./focus.ts";
import { everyVersion, versionOf } from "./itemKey.ts";
import { TagAddress } from "./Markdown.ts";
import { authorOf, MessageAuthor } from "./MessageAuthor.tsx";
import { connectionName } from "./names.ts";
import { EditOwn, OwnControls } from "./Own.tsx";
import { Respond } from "./Respond.tsx";
import { Item, Thread, threadKey } from "./Thread.tsx";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { TrustmarkLines } from "./Trustmarks.tsx";
import { type EventActions, useEventActions } from "./useEvents.ts";
import { lastOutcome } from "./lastError.ts";
import { type OfferActions, useOfferActions, useOffers } from "./useOffers.ts";
import { useOpened } from "./useOpened.ts";
import { useOwn } from "./useOwn.ts";
import { type OffersShown, offersPage, offersTagged, PAGES } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Choice } from "./ui/Choices.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Tag } from "./ui/Tag.tsx";

/** What each kind is called. */
export const KIND_NAMES: Readonly<Record<OfferKind, string>> = {
  give: "Give away",
  lend: "Lend",
  help: "Help",
  teach: "Teach",
};

/** The name of a kind. One that this code does not know is an offer of no particular kind. */
function kindName(kind: string): string {
  const known = knownKind(kind);
  return known === undefined ? "Offer" : KIND_NAMES[known];
}

/**
 * The offers of the user and their connections, the latest first. `only`
 * leaves those of one kind or with one tag, and the connections chosen leave
 * only theirs: an offer has to pass both.
 */
export function Offers({ filter, only }: { filter: ConnectionFilter; only: OffersShown }) {
  const { offers, isShown, none, someEnded, showsEnded, toggleEnded, error } = useOffers(filter, only);
  const doing = useOfferActions();
  const dates = useEventActions();
  const said = lastOutcome(doing.outcome, dates.outcome);
  const { people } = filter;
  const names = new Intl.ListFormat(undefined, { type: "disjunction" }).format([
    ...(filter.you ? ["you"] : []),
    ...filter.chosen.map(connectionName),
  ]);
  const all = only.kind === undefined && only.tag === undefined;
  return (
    <Section label="Offers" heading={doing.heading}>
      <nav aria-label="Kinds of offers">
        <Actions>
          <Act href={PAGES.offers} aria-current={all ? "page" : undefined}>
            All
          </Act>
          {OFFER_KINDS.map((kind) => (
            <Act key={kind} href={offersPage(kind)} aria-current={only.kind === kind ? "page" : undefined}>
              {KIND_NAMES[kind]}
            </Act>
          ))}
        </Actions>
      </nav>
      <Notice>
        {only.tag !== undefined && (
          <>
            Offers tagged #{only.tag}. <Act href={PAGES.offers}>Show all</Act>
          </>
        )}
      </Notice>
      <Notice>
        {people.size > 0 && (
          <>
            Only offers by {names}. <Act onClick={thenToTop(filter.clear)}>Show everyone's</Act>
          </>
        )}
      </Notice>
      <ErrorText error={said.error ?? error} />
      <Notice>{said.notice}</Notice>
      {none && (
        <Meta>
          {only.tag !== undefined
            ? "No offer you read has this tag."
            : people.size > 0
              ? "No offers from them here."
              : "No offers here yet."}
        </Meta>
      )}
      {offers !== undefined && offers.length > 0 && (
        // A tag in an offer, and in a reply to one, leads to the offers that have it.
        <TagAddress value={offersTagged}>
          <Rows data-testid="offers" hidden={none}>
            {offers.map((offer) => (
              <Card key={everyVersion(offer.item)} offer={offer} doing={doing} dates={dates} hidden={!isShown(offer)} />
            ))}
          </Rows>
        </TagAddress>
      )}
      {(someEnded || showsEnded) && (
        <Actions>
          <Act aria-pressed={showsEnded} onClick={toggleEnded}>
            Show ended
          </Act>
        </Actions>
      )}
    </Section>
  );
}

/** How an offer stands, in words. Its last day is said also while it is to come. */
function stands({ state, until }: OfferView): string {
  if (state === "ended") return `Ended on ${day(until!)}`;
  const said = state === "available" ? "Available" : "Not available";
  return until === undefined ? said : `${said}, until ${day(until)}`;
}

/** One offer: its kind and how it stands, who offers it, its words, its events, what can be done with it, and its replies. */
function Card(props: { offer: OfferView; doing: OfferActions; dates: EventActions; hidden: boolean }) {
  const { offer, doing, dates, hidden } = props;
  const { item, state, replies } = offer;
  const { actions } = doing;
  const { opened, spot } = useOpened<HTMLDivElement>(item.key);
  // Here and not beside the item, so that editing it leaves a reply that is being written under it.
  const own = useOwn(item, false, actions, { titleProblem: offerTitleProblem });
  const editing = own.mode === "edit";
  const coming = comingEvents(offer.dates);
  return (
    <li data-testid="offer" className={state === "available" ? undefined : "offer-off"} hidden={hidden}>
      <div ref={spot} tabIndex={-1} aria-current={opened ? "true" : undefined}>
        {editing ? (
          <EditOwn item={item} what="offer" own={own} />
        ) : (
          <Item
            item={item}
            lead={
              <>
                <Tag>{kindName(offer.kind)}</Tag> {stands(offer)} ·{" "}
              </>
            }
          />
        )}
      </div>
      <TrustmarkLines marks={offer.trustmarks} />
      {offer.dates !== undefined && <Dates offer={offer} dates={offer.dates} doing={dates} />}
      <Respond refKey={item.key} isPrivate={undefined} actions={actions}>
        {item.mine && !editing && (
          <OwnControls
            item={item}
            what="offer"
            own={own}
            actions={actions}
            stays={coming === 0 ? undefined : eventsStay(coming)}
          />
        )}
        {item.mine && state !== "ended" && (
          <Choice
            chosen={state === "available"}
            waits={actions.busy}
            onChange={(available) => doing.setAvailable(offer, available)}
          >
            Available
          </Choice>
        )}
        {!item.mine && <MessageAuthor item={item} readsYou={offer.readsYou} />}
      </Respond>
      {gathersInterest(offer.kind) && <Interest offer={offer} doing={doing} />}
      {replies.length > 0 && (
        <ul className="replies">
          {replies.map((r) => (
            <Thread key={threadKey(r)} thread={r} depth={1} actions={actions} parentVersion={versionOf(item)} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** On help and teaching: showing interest, who is interested, and who of them its author sees. */
function Interest({ offer, doing }: { offer: OfferView; doing: OfferActions }) {
  const { item, interested, readsYou } = offer;
  const { count = 0, mine = false, names = [] } = interested ?? {};
  return (
    <>
      <Actions>
        {!item.mine && (
          <Act aria-pressed={mine} busy={doing.actions.busy} onClick={() => doing.toggleInterest(offer)}>
            Interested
          </Act>
        )}
        <Meta>
          {count === 0
            ? "Nobody is interested yet."
            : names.length === 0
              ? `${count} interested`
              : `${count} interested: ${new Intl.ListFormat().format(names)}`}
        </Meta>
      </Actions>
      {item.mine ? (
        <Hint>You see only the people you read.</Hint>
      ) : (
        !readsYou && <Hint>{authorOf(item)} does not read you, and will not see this.</Hint>
      )}
    </>
  );
}
