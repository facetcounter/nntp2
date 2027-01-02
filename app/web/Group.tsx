/** One group: who is in it, its messages, and a box to write the next one in. */
import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { setLineField } from "../../src/connectionline.ts";
import { PARTLY_NOTE } from "../../src/message.ts";
import { GROUP_NOTE, groupLabel, personName, PRIVATE_WARNING, STOP_NOTE } from "../../src/privacy.ts";
import type { GroupView, MessageView, PersonView } from "../types.ts";
import { AskFirst } from "./AskFirst.tsx";
import { useAskFirst } from "./useAskFirst.ts";
import { AddConnection } from "./Connections.tsx";
import { EmojiToBox } from "./EmojiToBox.tsx";
import { moveFocus, useFocusAfter } from "./focus.ts";
import { GroupTitle, TitleChange, UnderTitle } from "./GroupTitle.tsx";
import { everyVersion, sameItem } from "./itemKey.ts";
import { LinkFinder, LinkHint } from "./LinkFinder.tsx";
import { Markdown } from "./Markdown.ts";
import { onlyEmoji } from "./onlyEmoji.ts";
import { Own } from "./Own.tsx";
import { PublishQuestion } from "./Publish.tsx";
import { useAtOnce, useGroupsBusy, useResumeGroup, useSend, useStopGroup } from "./queries.ts";
import { useGroupTitle } from "./useGroupTitle.ts";
import { useLinkFinder } from "./useLinkFinder.ts";
import { useMessageActions } from "./useMessageActions.ts";
import { useOpened } from "./useOpened.ts";
import type { OwnActions } from "./useOwn.ts";
import { eventWith, useOpenItem } from "./usePage.ts";
import { usePublishSent } from "./usePublishSent.ts";
import { type Start, useStart, withWords } from "./useStart.ts";
import { useStartPublish } from "./useStartPublish.ts";
import { useStored } from "./useStored.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice } from "./ui/Choices.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";
import { Time } from "./ui/Time.tsx";

/**
 * `shown` is false while something else is open. It is then hidden, and what is
 * being written in it stays. `start` has words to put in the box.
 */
export function Group(props: { group: GroupView; shown: boolean; start?: Start | undefined }) {
  const { group, shown, start } = props;
  const { people, messages, reading, warnings } = group;
  const { actions, notice, error, heading } = useMessageActions();
  const titling = useGroupTitle(group);
  /** Whom "Add connection" is open for. */
  const [adding, setAdding] = useState<PersonView>();
  const names = new Map(people.map((p) => [p.publicKey, personName(p)]));
  const toOthers = people.map((p) => p.publicKey);
  const open = useOpenItem();
  const toMessage = open !== undefined && messages.some((m) => sameItem(m.key, open));
  const doneAdding = () => setAdding(undefined);
  const strangers = people.filter((p) => !p.connection);
  // "Add connection" goes once they are one, before or after its dialog has closed.
  useFocusAfter(`${strangers.length} ${adding === undefined}`, () => moveFocus(null, heading.current));
  return (
    <Section
      label={<GroupTitle group={group} titling={titling} />}
      under={<UnderTitle group={group} titling={titling} />}
      heading={heading}
      hidden={!shown}
      aria-label={groupLabel(group)}
      data-testid="group"
    >
      {/* The heading, or the line under a title, names everyone, so only those there is something to do about are listed again. */}
      {strangers.length > 0 && (
        <Rows aria-label="In it, and not a connection of yours">
          {strangers.map((p) => (
            <Row
              key={p.publicKey}
              start={<>{personName(p)} · not a connection of yours</>}
              end={
                <Act aria-label={`Add connection: ${personName(p)}`} onClick={() => setAdding(p)}>
                  Add connection
                </Act>
              }
            />
          ))}
        </Rows>
      )}
      {warnings.map((w) => (
        <Status key={w} kind="waits">
          {w}
        </Status>
      ))}
      <ErrorText error={error} />
      <Notice>{notice}</Notice>
      <Reading id={group.id} people={toOthers} reading={reading} heading={heading} />
      {reading && (
        <>
          <Rows ordered aria-label="Messages">
            {messages.map((m) => (
              <Entry key={everyVersion(m)} message={m}>
                <Sent message={m} name={names.get(m.author)} actions={actions} />
              </Entry>
            ))}
          </Rows>
          <Write to={toOthers} shown={shown && !toMessage} first={!messages.some((m) => m.mine)} start={start} />
        </>
      )}
      {adding && (
        <Dialog title="Add connection" onClose={doneAdding}>
          <AddConnection line={lineFor(adding)} dismiss="Cancel" onDone={doneAdding} />
        </Dialog>
      )}
    </Section>
  );
}

/** The start of a connection line for someone in a group. The key makes sure that the address is theirs. */
const lineFor = ({ publicKey, location }: PersonView): string =>
  setLineField(setLineField("", "key", publicKey), "location", location ?? "");

/** The place of one message in the list, which a search can open. */
function Entry({ message, children }: { message: MessageView; children: React.ReactNode }) {
  const { opened, spot } = useOpened<HTMLDivElement>(message.key);
  return (
    <li
      data-testid="message"
      // A change of the title is a line about the group, and at no side.
      className={message.groupTitle !== undefined ? undefined : message.mine ? "said by-me" : "said"}
    >
      <div ref={spot} tabIndex={-1} aria-current={opened ? "true" : undefined}>
        {children}
      </div>
    </li>
  );
}

/**
 * One message, with what can be done to your own. A change of the title is a
 * line, and has no "Edit". Nor has a message with a part that is not shown,
 * which an edit would lose.
 */
function Sent(props: { message: MessageView; name: string | undefined; actions: OwnActions }) {
  const { message, name = "", actions } = props;
  const { groupTitle, partly, key, mine, sent } = message;
  const withoutEdit = { key, mine, ...(sent === undefined ? {} : { sent }) };
  const note = partly && <Hint>{PARTLY_NOTE}</Hint>;
  if (groupTitle !== undefined) {
    return (
      <Own item={withoutEdit} what="title" actions={actions}>
        <TitleChange message={{ ...message, groupTitle }} name={name} />
        {note}
      </Own>
    );
  }
  return (
    <Own item={partly ? withoutEdit : message} what="message" actions={actions}>
      <Message message={message} name={name} />
      {note}
    </Own>
  );
}

function Message({ message, name }: { message: MessageView; name: string | undefined }) {
  const big = onlyEmoji(message.text);
  return (
    <>
      <div className="title-line">
        <strong>{message.mine ? "You" : name}</strong>
        <Meta>
          {/* The time is last, so that every one of them is at the edge. */}
          {message.unpublished && "Not published yet · "}
          {message.edited && "edited · "}
          <Time at={message.created} />
        </Meta>
      </div>
      {/* No author: a message has no images, so each shows as what it is said to show. */}
      <div className={big ? "only-emoji" : undefined}>
        {/* Four spaces at the start of a line would make it code. */}
        <Markdown
          text={big ? message.text.replace(/^[ \t]+/gm, "") : message.text}
          tags={message.tags}
          {...(message.links === undefined ? {} : { links: message.links })}
        />
      </div>
    </>
  );
}

/** "New event" for these people and "Stop reading", which asks first, or "Read it again". */
function Reading(props: {
  id: string;
  people: readonly string[];
  reading: boolean;
  heading: React.RefObject<HTMLHeadingElement | null>;
}) {
  const { id, people, reading, heading } = props;
  const [asking, setAsking] = useState(false);
  const stop = useStopGroup();
  const resume = useResumeGroup();
  const busy = useGroupsBusy();
  // The button that was pressed goes, so the focus goes to the heading.
  useFocusAfter(reading, () => moveFocus(null, heading.current));
  return (
    <>
      <ErrorText error={reading ? stop.error : resume.error} />
      {reading ? (
        <Actions>
          <Act href={eventWith(id)}>New event</Act>
          <Act onClick={() => setAsking(true)}>Stop reading</Act>
        </Actions>
      ) : (
        <Status
          kind="note"
          action={
            <Act busy={resume.isPending} disabled={busy} onClick={() => resume.mutate(people)}>
              Read it again
            </Act>
          }
        >
          You stopped reading this group. The others were not told.
        </Status>
      )}
      {asking && (
        <Dialog title="Stop reading this group?" onClose={() => setAsking(false)}>
          <p>{STOP_NOTE}</p>
          <Actions>
            <Act onClick={() => setAsking(false)}>Cancel</Act>
            <Button
              disabled={busy}
              onClick={() => {
                setAsking(false);
                stop.mutate(people);
              }}
            >
              Stop reading
            </Button>
          </Actions>
        </Dialog>
      )}
    </>
  );
}

/**
 * The box for the next message. It comes into view with the group, because the
 * latest messages are above it, unless one message was opened, for which
 * `shown` is false. Before the `first` message of yours in a group
 * it asks, and says who can read it and what the group tells its hosts.
 * With "Return sends", Return publishes the message too, and "Send" does not.
 */
function Write(props: { to: readonly string[]; shown: boolean; first: boolean; start: Start | undefined }) {
  const { to, shown, first, start } = props;
  const [text, setText] = useState("");
  const box = useStart(start, shown, ({ words }) => setText((now) => withWords(now, words)));
  const finder = useLinkFinder({ box, text, setText, isPrivate: true });
  const hint = useId();
  const send = useSend();
  const starting = useStartPublish();
  const publishSent = usePublishSent(starting.start);
  // Whether Return sent it. The question before a first message is between the key and the sending.
  const byReturn = useRef(false);
  const sendIt = () => {
    const publishes = byReturn.current;
    send.mutate(
      { to, text },
      {
        onSuccess: ({ key }) => {
          setText("");
          // There is nothing to send any more, so the button that had the focus is disabled.
          moveFocus(button.current, box.current);
          if (publishes) void publishSent(key);
        },
      },
    );
  };
  const asked = useAskFirst("messaging", sendIt);
  const busy = useGroupsBusy();
  const atOnce = useAtOnce();
  // Off at first: a message is Markdown, and Return starts a new line in it.
  const [kept, keep] = useStored("return-sends");
  const returnSends = kept === "on";
  const button = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    if (shown) form.current?.scrollIntoView({ block: "nearest" });
  }, [shown]);
  const submit = (withReturn: boolean) => {
    byReturn.current = withReturn;
    if (first) asked.start();
    else sendIt();
  };
  return (
    <>
      <form
        ref={form}
        className="compose"
        aria-busy={send.isPending}
        onSubmit={(e) => {
          e.preventDefault();
          submit(false);
        }}
      >
        <textarea
          ref={box}
          aria-label="Message"
          aria-describedby={hint}
          value={text}
          onChange={finder.typed}
          onKeyDown={(e) => {
            // Not while a word is being put together, such as in Japanese, where Return picks it.
            if (!returnSends || e.key !== "Enter" || e.nativeEvent.isComposing) return;
            if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
            e.preventDefault();
            if (!busy && text.trim() !== "") submit(true);
          }}
          readOnly={send.isPending}
          rows={3}
          placeholder="Write a message. Markdown works."
        />
        <LinkHint id={hint} />
        <ErrorText error={send.error} />
        <Actions>
          <EmojiToBox box={box} label="Add an emoji to your message" disabled={send.isPending} />
          <LinkFinder finder={finder} disabled={send.isPending} />
          <Button
            ref={button}
            type="submit"
            busy={send.isPending}
            waiting="Saving…"
            disabled={busy || text.trim() === ""}
          >
            Send
          </Button>
          {/* Beside "Send", with what it means where the pointer rests: a line has no room for a note. */}
          <Choice
            chosen={returnSends}
            onChange={(on) => keep(on ? "on" : null)}
            means="Return sends the message and publishes it. Shift and Return starts a new line."
          >
            Return sends
          </Choice>
          <Hint>
            {atOnce
              ? "Signed, saved and published at once."
              : returnSends
                ? 'Return publishes it too. After "Send", they get it once you press "Publish".'
                : 'Signed and saved. They get it once you press "Publish".'}
          </Hint>
        </Actions>
      </form>
      {/* Outside the form: a button in it would send the form again. */}
      <AskFirst title="Send your first message here?" yes="Send" asked={asked}>
        <Status kind="waits">{PRIVATE_WARNING}</Status>
        <p>{GROUP_NOTE}</p>
      </AskFirst>
      {/* Not in this group, which is hidden once the user opens something else, and an open dialog with it. */}
      {createPortal(<PublishQuestion starting={starting} stays={box} />, document.body)}
    </>
  );
}
