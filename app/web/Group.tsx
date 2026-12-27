/** One group: who is in it, its messages, and a box to write the next one in. */
import { useLayoutEffect, useRef, useState } from "react";
import { setLineField } from "../../src/connectionline.ts";
import { GROUP_NOTE, groupLabel, personName, PRIVATE_WARNING, STOP_NOTE } from "../../src/privacy.ts";
import type { GroupView, MessageView, PersonView } from "../types.ts";
import { AskFirst } from "./AskFirst.tsx";
import { useAskFirst } from "./useAskFirst.ts";
import { AddConnection } from "./Connections.tsx";
import { moveFocus } from "./focus.ts";
import { GroupTitle, TitleChange, UnderTitle } from "./GroupTitle.tsx";
import { everyVersion, sameItem } from "./itemKey.ts";
import { Markdown } from "./Markdown.ts";
import { Own } from "./Own.tsx";
import { useAtOnce, useGroupsBusy, useResumeGroup, useSend, useStopGroup } from "./queries.ts";
import { useGroupTitle } from "./useGroupTitle.ts";
import { useMessageActions } from "./useMessageActions.ts";
import { useOpened } from "./useOpened.ts";
import type { OwnActions } from "./useOwn.ts";
import { useOpenItem } from "./usePage.ts";
import { type Start, useStart, withWords } from "./useStart.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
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
  const doneAdding = () => {
    setAdding(undefined);
    moveFocus(null, heading.current);
  };
  return (
    <Section
      label={<GroupTitle group={group} titling={titling} />}
      under={<UnderTitle group={group} titling={titling} />}
      heading={heading}
      hidden={!shown}
      aria-label={groupLabel(group)}
      data-testid="group"
    >
      <Rows aria-label="Who is in it, besides you">
        {people.map((p) => (
          <Row
            key={p.publicKey}
            start={
              <>
                {personName(p)}
                {!p.connection && " · not a connection of yours"}
              </>
            }
            end={
              !p.connection && (
                <Act aria-label={`Add connection: ${personName(p)}`} onClick={() => setAdding(p)}>
                  Add connection
                </Act>
              )
            }
          />
        ))}
      </Rows>
      {warnings.map((w) => (
        <Status key={w} kind="waits">
          {w}
        </Status>
      ))}
      <ErrorText error={error} />
      <Notice>{notice}</Notice>
      <Reading people={toOthers} reading={reading} heading={heading} />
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
    <li data-testid="message">
      <div ref={spot} tabIndex={-1} aria-current={opened ? "true" : undefined}>
        {children}
      </div>
    </li>
  );
}

/** One message, with what can be done to your own. A change of the title is a line, and has no "Edit". */
function Sent(props: { message: MessageView; name: string | undefined; actions: OwnActions }) {
  const { message, name = "", actions } = props;
  const { groupTitle } = message;
  if (groupTitle !== undefined) {
    const { key, mine, sent } = message;
    return (
      <Own item={{ key, mine, ...(sent === undefined ? {} : { sent }) }} what="title" actions={actions}>
        <TitleChange message={{ ...message, groupTitle }} name={name} />
      </Own>
    );
  }
  return (
    <Own item={message} what="message" actions={actions}>
      <Message message={message} name={name} />
    </Own>
  );
}

function Message({ message, name }: { message: MessageView; name: string | undefined }) {
  return (
    <>
      <Meta>
        <strong>{message.mine ? "You" : name}</strong> · <Time at={message.created} />
        {message.edited && " · edited"}
        {message.unpublished && " · Not published yet"}
      </Meta>
      {/* No author: a message has no images, so each shows as what it is said to show. */}
      <Markdown text={message.text} />
    </>
  );
}

/** "Stop reading", which asks first, or "Read it again". */
function Reading(props: {
  people: readonly string[];
  reading: boolean;
  heading: React.RefObject<HTMLHeadingElement | null>;
}) {
  const { people, reading, heading } = props;
  const [asking, setAsking] = useState(false);
  const stop = useStopGroup();
  const resume = useResumeGroup();
  const busy = useGroupsBusy();
  // The button that was pressed goes, so the focus goes to the heading.
  const then = { onSuccess: () => moveFocus(null, heading.current) };
  return (
    <>
      <ErrorText error={reading ? stop.error : resume.error} />
      {reading ? (
        <Act onClick={() => setAsking(true)}>Stop reading</Act>
      ) : (
        <Status
          kind="note"
          action={
            <Act disabled={busy} onClick={() => resume.mutate(people, then)}>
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
                stop.mutate(people, then);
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
 */
function Write(props: { to: readonly string[]; shown: boolean; first: boolean; start: Start | undefined }) {
  const { to, shown, first, start } = props;
  const [text, setText] = useState("");
  const box = useStart(start, shown, ({ words }) => setText((now) => withWords(now, words)));
  const send = useSend();
  const sendIt = () => send.mutate({ to, text }, { onSuccess: () => setText("") });
  const asked = useAskFirst("messaging", sendIt);
  const busy = useGroupsBusy();
  const atOnce = useAtOnce();
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    if (shown) form.current?.scrollIntoView({ block: "nearest" });
  }, [shown]);
  return (
    <>
      <form
        ref={form}
        className="compose"
        aria-busy={send.isPending}
        onSubmit={(e) => {
          e.preventDefault();
          if (first) asked.start();
          else sendIt();
        }}
      >
        <textarea
          ref={box}
          aria-label="Message"
          value={text}
          onChange={(e) => setText(e.target.value)}
          readOnly={send.isPending}
          rows={3}
          placeholder="Write a message. Markdown works."
        />
        <ErrorText error={send.error} />
        <Actions>
          <Button type="submit" disabled={busy || text.trim() === ""}>
            {send.isPending ? "Saving…" : "Send"}
          </Button>
          <Hint>
            {atOnce
              ? "Signed, saved and published at once."
              : 'Signed and saved. They get it once you press "Publish".'}
          </Hint>
        </Actions>
      </form>
      {/* Outside the form: a button in it would send the form again. */}
      <AskFirst title="Send your first message here?" yes="Send" asked={asked}>
        <Status kind="waits">{PRIVATE_WARNING}</Status>
        <p>{GROUP_NOTE}</p>
      </AskFirst>
    </>
  );
}
