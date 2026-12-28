import { useId, useRef, useState } from "react";
import type { EventView, OfferView } from "../types.ts";
import { during, when as moment } from "./common.tsx";
import { AnswerButtons, Cancel, WhoSees } from "./Events.tsx";
import { usePanelFocus } from "./focus.ts";
import { everyVersion } from "./itemKey.ts";
import { LinkFinder, LinkHint } from "./LinkFinder.tsx";
import { LATEST, zoneNote } from "./localTime.ts";
import { itemPage } from "./usePage.ts";
import type { EventActions } from "./useEvents.ts";
import { useLinkFinder } from "./useLinkFinder.ts";
import { usePostEvent } from "./usePostEvent.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Tag } from "./ui/Tag.tsx";

/** How many dates show before the rest are asked for. */
const SHOWN = 3;

/**
 * The events of an offer to teach that are not past, which this card calls dates, the soonest first, each
 * with its answers. Your own can have one more while it is available.
 */
export function Dates(props: { offer: OfferView; dates: readonly EventView[]; doing: EventActions }) {
  const { offer, dates, doing } = props;
  const [all, setAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const { opener, box } = usePanelFocus<HTMLInputElement>(adding);
  const takesMore = offer.item.mine && offer.state === "available";
  const more = dates.length - SHOWN;
  return (
    <Section
      label="Dates"
      level={4}
      actions={
        takesMore && (
          <Act ref={opener} aria-expanded={adding} onClick={() => setAdding((now) => !now)}>
            Add a date
          </Act>
        )
      }
    >
      {/* Hidden and not taken out, so that what was typed stays when it is closed or the offer is not available. */}
      {offer.item.mine && (
        <div hidden={!adding || !takesMore}>
          <AddDate offer={everyVersion(offer.item)} starts={box} onClose={() => setAdding(false)} />
        </div>
      )}
      {dates.length === 0 && <Meta>No dates yet</Meta>}
      {dates.length > 0 && (
        <Rows ordered data-testid="dates">
          {(all ? dates : dates.slice(0, SHOWN)).map((date) => (
            <DateRow key={everyVersion(date.item)} date={date} offerTitle={offer.item.title} doing={doing} />
          ))}
        </Rows>
      )}
      {more > 0 && (
        <Actions>
          <Act aria-expanded={all} onClick={() => setAll((now) => !now)}>
            {more === 1 ? "1 more date" : `${more} more dates`}
          </Act>
        </Actions>
      )}
      {dates.length > 0 && <WhoSees event={offer} />}
    </Section>
  );
}

/** One event of the offer: when it is, what its author says of it, and who is coming. */
function DateRow(props: { date: EventView; offerTitle: string | undefined; doing: EventActions }) {
  const { date, offerTitle, doing } = props;
  const { item, when, ends, state } = date;
  const spot = useRef<HTMLDivElement>(null);
  const at = during(when, ends);
  return (
    <li data-testid="date" className={state === "cancelled" ? "date-cancelled" : undefined}>
      <div ref={spot} tabIndex={-1}>
        <Meta>
          {state === "cancelled" && <Tag>Cancelled</Tag>}{" "}
          <time className="event-when" dateTime={when} title={moment(when)}>
            {at}
          </time>
          {item.title !== offerTitle && <> · {item.title}</>}
        </Meta>
      </div>
      <AnswerButtons event={date} doing={doing} label={`Are you coming? ${at}`}>
        <Act href={itemPage(everyVersion(item))} aria-label={`Details of ${at}`}>
          Details
        </Act>
        {item.mine && state === "coming" && (
          <Cancel busy={doing.actions.busy} date={at} onCancel={(button) => doing.cancel(date, button, spot.current)} />
        )}
      </AnswerButtons>
    </li>
  );
}

/** The box that attaches one more event to an offer of yours. `starts` is its first field, which gets the focus. */
function AddDate(props: { offer: string; starts: React.Ref<HTMLInputElement>; onClose: () => void }) {
  const { offer, starts, onClose } = props;
  const date = usePostEvent(onClose, offer);
  const { text, setText, saving } = date;
  const box = useRef<HTMLTextAreaElement>(null);
  const finder = useLinkFinder({ box, text, setText, offered: true });
  const hint = useId();
  return (
    <form
      className="compose"
      aria-label="Add a date"
      aria-busy={saving}
      onSubmit={(e) => {
        e.preventDefault();
        date.send();
      }}
    >
      <Field label="Starts" hint={zoneNote()} error={date.startsProblem}>
        {(control) => (
          <input
            {...control}
            ref={starts}
            type="datetime-local"
            max={LATEST}
            value={date.starts}
            onChange={(e) => date.setStarts(e.target.value)}
            readOnly={saving}
          />
        )}
      </Field>
      <Field label="Ends (optional)" error={date.endsProblem}>
        {(control) => (
          <input
            {...control}
            type="datetime-local"
            max={LATEST}
            value={date.ends}
            onChange={(e) => date.setEnds(e.target.value)}
            readOnly={saving}
          />
        )}
      </Field>
      <textarea
        ref={box}
        aria-label="About the date"
        aria-describedby={hint}
        value={text}
        onChange={finder.typed}
        readOnly={saving}
        rows={2}
        placeholder="Say where it is, or what to bring."
      />
      <LinkHint finder={finder} id={hint} />
      <ErrorText error={date.error} />
      <Actions>
        <Button type="submit" busy={saving} waiting="Saving…" disabled={!date.canSend}>
          Publish date
        </Button>
        <Act disabled={saving} onClick={onClose}>
          Close
        </Act>
        <LinkFinder finder={finder} disabled={saving} />
      </Actions>
    </form>
  );
}
