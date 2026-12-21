/** One group: who is in it, its messages, and a box to write the next one in. */
import { useLayoutEffect, useRef, useState } from "react";
import { setLineField } from "../../src/connectionline.ts";
import { GROUP_NOTE, groupName, personName, PRIVATE_WARNING, STOP_NOTE } from "../../src/privacy.ts";
import type { GroupView, MessageView, PersonView } from "../types.ts";
import { AskFirst } from "./AskFirst.tsx";
import { when } from "./common.tsx";
import { useAskFirst } from "./useAskFirst.ts";
import { AddConnection } from "./Connections.tsx";
import { moveFocus } from "./focus.ts";
import { everyVersion } from "./itemKey.ts";
import { Markdown } from "./Markdown.ts";
import { Own } from "./Own.tsx";
import { useAtOnce, useGroupsBusy, useResumeGroup, useSend, useStopGroup } from "./queries.ts";
import { useMessageActions } from "./useMessageActions.ts";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Notice } from "./ui/Notice.tsx";

/** `shown` is false while something else is open. It is then hidden, and what is being written in it stays. */
export function Group({ group, shown }: { group: GroupView; shown: boolean }) {
  const { people, messages, reading, warnings } = group;
  const { actions, notice, error, heading } = useMessageActions();
  /** Whom "Add connection" is open for. */
  const [adding, setAdding] = useState<PersonView>();
  const names = new Map(people.map((p) => [p.publicKey, personName(p)]));
  const toOthers = people.map((p) => p.publicKey);
  const doneAdding = () => {
    setAdding(undefined);
    moveFocus(null, heading.current);
  };
  return (
    <section className="group" hidden={!shown} aria-label={groupName(group)} data-testid="group">
      <h2 ref={heading} tabIndex={-1}>
        {groupName(group)}
      </h2>
      <ul className="group-people small" aria-label="Who is in it, besides you">
        {people.map((p) => (
          <li key={p.publicKey}>
            {personName(p)}
            {!p.connection && (
              <>
                {" "}
                <span className="muted">· not a connection of yours</span>{" "}
                <button
                  className="link small"
                  aria-label={`Add connection: ${personName(p)}`}
                  onClick={() => setAdding(p)}
                >
                  Add connection
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {warnings.map((w) => (
        <p key={w} className="warning small">
          {w}
        </p>
      ))}
      <ErrorText error={error} />
      <Notice>{notice}</Notice>
      <Reading people={toOthers} reading={reading} heading={heading} />
      {reading && (
        <>
          <ol className="posts" aria-label="Messages">
            {messages.map((m) => (
              <li key={everyVersion(m)} data-testid="message">
                <Own item={m} what="message" actions={actions}>
                  <Message message={m} name={names.get(m.author)} />
                </Own>
              </li>
            ))}
          </ol>
          <Write to={toOthers} shown={shown} first={!messages.some((m) => m.mine)} />
        </>
      )}
      {adding && (
        <Dialog title="Add connection" onClose={doneAdding}>
          <AddConnection line={lineFor(adding)} dismiss="Cancel" onDone={doneAdding} />
        </Dialog>
      )}
    </section>
  );
}

/** The start of a connection line for someone in a group. The key makes sure that the address is theirs. */
const lineFor = ({ publicKey, location }: PersonView): string =>
  setLineField(setLineField("", "key", publicKey), "location", location ?? "");

function Message({ message, name }: { message: MessageView; name: string | undefined }) {
  return (
    <>
      <div className="small">
        <strong>{message.mine ? "You" : name}</strong>{" "}
        <span className="muted">
          · {when(message.created)}
          {message.edited && " · edited"}
          {message.unpublished && " · Not published yet"}
        </span>
      </div>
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
        <button className="link small" onClick={() => setAsking(true)}>
          Stop reading
        </button>
      ) : (
        <>
          <p className="muted">You stopped reading this group. The others were not told.</p>
          <button className="small" disabled={busy} onClick={() => resume.mutate(people, then)}>
            Read it again
          </button>
        </>
      )}
      {asking && (
        <Dialog title="Stop reading this group?" onClose={() => setAsking(false)}>
          <p>{STOP_NOTE}</p>
          <div className="row end">
            <button className="secondary" onClick={() => setAsking(false)}>
              Cancel
            </button>
            <button
              disabled={busy}
              onClick={() => {
                setAsking(false);
                stop.mutate(people, then);
              }}
            >
              Stop reading
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/**
 * The box for the next message. It comes into view with the group, because the
 * latest messages are above it. Before the `first` message of yours in a group
 * it asks, and says who can read it and what the group tells its hosts.
 */
function Write({ to, shown, first }: { to: readonly string[]; shown: boolean; first: boolean }) {
  const [text, setText] = useState("");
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
          aria-label="Message"
          value={text}
          onChange={(e) => setText(e.target.value)}
          readOnly={send.isPending}
          rows={3}
          placeholder="Write a message. Markdown works."
        />
        <ErrorText error={send.error} />
        <div className="row">
          <button type="submit" disabled={busy || text.trim() === ""}>
            {send.isPending ? "Saving…" : "Send"}
          </button>
          <span className="muted small">
            {atOnce
              ? "Signed, saved and published at once."
              : 'Signed and saved. They get it once you press "Publish".'}
          </span>
        </div>
      </form>
      {/* Outside the form: a button in it would send the form again. */}
      <AskFirst title="Send your first message here?" yes="Send" asked={asked}>
        <p className="warning">{PRIVATE_WARNING}</p>
        <p>{GROUP_NOTE}</p>
      </AskFirst>
    </>
  );
}
