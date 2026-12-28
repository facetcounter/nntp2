import { useRef, useState } from "react";
import { EVENT_ANSWERS, type EventAnswer, eventTitleProblem } from "../../src/events.ts";
import { personName, readerNames } from "../../src/privacy.ts";
import type { AnsweredView, EventView } from "../types.ts";
import { during, when as moment } from "./common.tsx";
import { thenToTop } from "./focus.ts";
import { everyVersion, versionOf } from "./itemKey.ts";
import { LATEST, localOf, unreadable, utcOf, zoneNote } from "./localTime.ts";
import { TagAddress } from "./Markdown.ts";
import { authorOf, MessageAuthor } from "./MessageAuthor.tsx";
import { connectionName } from "./names.ts";
import { EditOwn, OwnControls } from "./Own.tsx";
import { Respond } from "./Respond.tsx";
import { Item, Thread, threadKey } from "./Thread.tsx";
import { TrustmarkLines } from "./Trustmarks.tsx";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { type EventActions, ownAnswer, useEventActions, useEvents } from "./useEvents.ts";
import { useOpened } from "./useOpened.ts";
import { useOwn } from "./useOwn.ts";
import { eventsTagged, itemPage, PAGES } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";
import { Tag } from "./ui/Tag.tsx";

/** What each answer is called. */
const ANSWER_NAMES: Readonly<Record<EventAnswer, string>> = { yes: "Yes", maybe: "Maybe", no: "No" };

/**
 * The events of the user and their connections, the soonest first. `tag`
 * leaves those that have it, and the connections chosen leave only theirs: an
 * event has to pass both.
 */
export function Events({ filter, tag }: { filter: ConnectionFilter; tag: string | undefined }) {
  const { events, isShown, none, somePast, showsPast, togglePast, error } = useEvents(filter, tag);
  const doing = useEventActions();
  const { people } = filter;
  const names = new Intl.ListFormat(undefined, { type: "disjunction" }).format([
    ...(filter.you ? ["you"] : []),
    ...filter.chosen.map(connectionName),
  ]);
  return (
    <Section label="Events" heading={doing.heading}>
      <Notice>
        {tag !== undefined && (
          <>
            Events tagged #{tag}. <Act href={PAGES.events}>Show all</Act>
          </>
        )}
      </Notice>
      <Notice>
        {people.size > 0 && (
          <>
            Only events by {names}. <Act onClick={thenToTop(filter.clear)}>Show everyone's</Act>
          </>
        )}
      </Notice>
      <ErrorText error={doing.outcome.error ?? error} />
      <Notice>{doing.outcome.notice}</Notice>
      {none && (
        <Meta>
          {tag !== undefined
            ? "No event you read has this tag."
            : people.size > 0
              ? "No events from them here."
              : "No events here yet."}
        </Meta>
      )}
      {events !== undefined && events.length > 0 && (
        // A tag in an event, and in a reply to one, leads to the events that have it.
        <TagAddress value={eventsTagged}>
          <Rows data-testid="events" hidden={none}>
            {events.map((event) => (
              <Card key={everyVersion(event.item)} event={event} doing={doing} hidden={!isShown(event)} />
            ))}
          </Rows>
        </TagAddress>
      )}
      {(somePast || showsPast) && (
        <Actions>
          <Act aria-pressed={showsPast} onClick={togglePast}>
            Show past
          </Act>
        </Actions>
      )}
    </Section>
  );
}

/**
 * The box for a new end while an event of your own is edited, and what of it
 * to save: nothing until it is changed, and nothing once the event is past.
 */
function useNewEnd({ when, ends, state }: EventView) {
  const [last, setTyped] = useState<string>();
  const typed = state === "past" ? undefined : last;
  const is = typed ?? (ends === undefined ? "" : localOf(ends));
  const at = typed === undefined ? ends : utcOf(typed);
  const wrong = typed !== undefined && at !== undefined && Date.parse(at) <= Date.parse(when);
  return {
    value: is,
    type: setTyped,
    reset: () => setTyped(undefined),
    problem: unreadable(typed ?? "") ?? (wrong ? "The end has to be after the start." : undefined),
    change: typed === undefined ? {} : { ends: at ?? null },
  };
}

/** One event: when it is and how it stands, who holds it, its words, who is coming, and its replies. */
function Card({ event, doing, hidden }: { event: EventView; doing: EventActions; hidden: boolean }) {
  const { item, state, when, ends, replies } = event;
  const { actions } = doing;
  const { opened, spot } = useOpened<HTMLDivElement>(item.key);
  const end = useNewEnd(event);
  // Here and not beside the item, so that editing it leaves a reply that is being written under it.
  const own = useOwn(item, false, actions, {
    titleProblem: eventTitleProblem,
    more: end.problem === undefined ? end.change : undefined,
    onEdit: end.reset,
  });
  const editing = own.mode === "edit";
  return (
    <li data-testid="event" className={state === "coming" ? undefined : `event-${state}`} hidden={hidden}>
      <div ref={spot} tabIndex={-1} aria-current={opened ? "true" : undefined}>
        {editing ? (
          <EditOwn item={item} what="event" own={own}>
            {state !== "past" && (
              <Field label="Ends (optional)" hint={zoneNote()} error={end.problem}>
                {(control) => (
                  <input
                    {...control}
                    type="datetime-local"
                    max={LATEST}
                    value={end.value}
                    onChange={(e) => end.type(e.target.value)}
                    readOnly={own.saving}
                  />
                )}
              </Field>
            )}
          </EditOwn>
        ) : (
          <>
            {event.offer !== undefined && <PartOf offer={event.offer} />}
            <Item
              item={item}
              lead={
                <>
                  {state !== "coming" && <Tag>{state === "past" ? "Past" : "Cancelled"}</Tag>}{" "}
                  <time className="event-when" dateTime={when} title={moment(when)}>
                    {during(when, ends)}
                  </time>{" "}
                  ·{" "}
                </>
              }
            />
          </>
        )}
      </div>
      <TrustmarkLines marks={event.trustmarks} />
      <Answers event={event} doing={doing} />
      <Respond refKey={item.key} isPrivate={item.private} actions={actions}>
        {item.mine && !editing && state === "coming" && (
          <Cancel busy={actions.busy} onCancel={(button) => doing.cancel(event, button, spot.current)} />
        )}
        {item.mine && !editing && <OwnControls item={item} what="event" own={own} actions={actions} />}
        {!item.mine && <MessageAuthor item={item} readsYou={event.readsYou} />}
      </Respond>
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

/** Over an event of an offer: which offer it is, as a link to it. */
function PartOf({ offer: { ref, title } }: { offer: NonNullable<EventView["offer"]> }) {
  if (title === undefined) return <Meta>Part of an offer that is not here</Meta>;
  return (
    <Actions>
      <Act href={itemPage(ref)}>Part of “{title}”</Act>
    </Actions>
  );
}

/** Who gave an answer, as "Brian and Phil", with how many of them have no name. */
function whoSaid({ count, names }: AnsweredView): string {
  if (count === 0) return "nobody";
  const nameless = count - names.length;
  return new Intl.ListFormat().format([...names, ...(nameless > 0 ? [`${nameless} with no name`] : [])]);
}

/** Whether you come, who else does, who of those invited did not say, and who sees your answer. */
function Answers({ event, doing }: { event: EventView; doing: EventActions }) {
  const { invited = [], waiting = [], warnings = [] } = event;
  const silent = invited.filter((p) => waiting.includes(p.publicKey)).map(personName);
  return (
    <>
      <AnswerButtons event={event} doing={doing} label="Are you coming?">
        {silent.length > 0 && <Meta>No answer yet: {new Intl.ListFormat("en").format(silent)}.</Meta>}
      </AnswerButtons>
      {warnings.map((warning) => (
        <Status key={warning} kind="waits">
          {warning}
        </Status>
      ))}
      {(event.item.mine || event.state === "coming") && <WhoSees event={event} />}
    </>
  );
}

/** Who of those who answer the author sees, when that is not everyone, and who sees an answer to a private event. */
export function WhoSees({ event: { item, readsYou } }: { event: Pick<EventView, "item" | "readsYou"> }) {
  if (item.private !== undefined) {
    const { leftOut } = item.private;
    return (
      <>
        <Hint>Everyone invited sees your answer.</Hint>
        {leftOut.length > 0 && (
          <Status kind="waits">
            You do not have the encryption key of everyone, so your answer leaves out: {readerNames(leftOut)}.
          </Status>
        )}
      </>
    );
  }
  if (item.mine) return <Hint>You see only the answers of people you read.</Hint>;
  return readsYou ? null : <Hint>{authorOf(item)} does not read you, and will not see your answer.</Hint>;
}

/**
 * The three answers, and who gave each. Only an event that is to come can be
 * answered. `label` is the question, and `children` what else is in the line.
 */
export function AnswerButtons(props: {
  event: EventView;
  doing: EventActions;
  label: string;
  children?: React.ReactNode;
}) {
  const { event, doing, label, children } = props;
  const mine = ownAnswer(event);
  return (
    <div role="group" aria-label={label}>
      <Actions>
        {EVENT_ANSWERS.map((word) => (
          <Act
            key={word}
            aria-pressed={mine === word}
            busy={doing.actions.busy && event.state === "coming"}
            disabled={event.state !== "coming"}
            onClick={() => doing.toggleAnswer(event, word)}
          >
            {ANSWER_NAMES[word]}
          </Act>
        ))}
        <Meta>{EVENT_ANSWERS.map((word) => `${ANSWER_NAMES[word]}: ${whoSaid(event[word])}.`).join(" ")}</Meta>
        {children}
      </Actions>
    </div>
  );
}

/**
 * "Cancel event", and the question that it asks. `onCancel` is given the
 * button, which goes once it is done. For one of several events of an offer, `date` says which.
 */
export function Cancel(props: { busy: boolean; onCancel: (button: Element | null) => void; date?: string }) {
  const { busy, onCancel, date } = props;
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Act ref={button} aria-label={date === undefined ? undefined : `Cancel ${date}`} onClick={() => setAsking(true)}>
        {date === undefined ? "Cancel event" : "Cancel"}
      </Act>
      {asking && (
        <Dialog title="Cancel this event?" onClose={() => setAsking(false)}>
          <p>It stays in the list as cancelled until its date has passed, so that everyone who answered sees it.</p>
          <p>Removing it instead would tell nobody. You cannot take this back: write another event for another date.</p>
          <Actions>
            <Act onClick={() => setAsking(false)}>Keep it</Act>
            <Button
              danger
              disabled={busy}
              onClick={() => {
                setAsking(false);
                onCancel(button.current);
              }}
            >
              Cancel event
            </Button>
          </Actions>
        </Dialog>
      )}
    </>
  );
}
