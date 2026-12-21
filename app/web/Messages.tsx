/** The page of messages: your groups, and beside them the one that is open, or a new message. */
import { useLayoutEffect, useRef } from "react";
import { GROUP_NOTE, groupName, PRIVATE_WARNING } from "../../src/privacy.ts";
import type { GroupView } from "../types.ts";
import { when } from "./common.tsx";
import { content, moveFocus } from "./focus.ts";
import { Group } from "./Group.tsx";
import { useAtOnce, useGroups } from "./queries.ts";
import { PersonBox } from "./Readers.tsx";
import { useNewMessage } from "./useNewMessage.ts";
import { groupPage, PAGES } from "./usePage.ts";
import { useVisited } from "./useVisited.ts";
import { ErrorText } from "./ui/ErrorText.tsx";

/** `open` is the id of the group in the address, if there is one. `shown` is whether this page is the one open. */
export function Messages({ open, shown }: { open: string | undefined; shown: boolean }) {
  const { data, error } = useGroups();
  // What was open is hidden and not taken out, so that what is being written in it stays.
  const visited = useVisited(open);
  const groups = data?.groups ?? [];
  // What is beside the list changes with the group, and takes the focus out of view if it had it. A link in the
  // list keeps it.
  const pane = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  useLayoutEffect(() => {
    if (was.current !== open) moveFocus(pane.current, content());
    was.current = open;
  }, [open]);
  return (
    <section className="card messages">
      <GroupList groups={groups} open={open} shown={shown} />
      <div ref={pane}>
        <ErrorText error={error} />
        <div hidden={open !== undefined}>
          <NewMessage />
        </div>
        {data !== undefined && open !== undefined && !groups.some((g) => g.id === open) && (
          <p className="muted">
            There are no messages in that group here. Its last one may be removed, or not fetched yet.
          </p>
        )}
        {groups
          .filter((g) => visited.includes(g.id))
          .map((g) => (
            <Group key={g.id} group={g} shown={shown && g.id === open} />
          ))}
      </div>
    </section>
  );
}

function GroupList(props: { groups: readonly GroupView[]; open: string | undefined; shown: boolean }) {
  const { groups, open, shown } = props;
  const link = (g: GroupView) => {
    const last = g.messages.at(-1)?.created;
    return (
      <li key={g.id}>
        <a href={groupPage(g.id)} aria-current={g.id === open ? "page" : undefined}>
          {groupName(g)}
          {last !== undefined && (
            <time className="muted small" dateTime={last}>
              {when(last)}
            </time>
          )}
        </a>
      </li>
    );
  };
  const stopped = groups.filter((g) => !g.reading);
  return (
    <nav className="groups" aria-label="Groups">
      <h2>Messages</h2>
      <a href={PAGES.messages} aria-current={shown && open === undefined ? "page" : undefined}>
        New message
      </a>
      {groups.length === 0 && <p className="muted small">No messages yet.</p>}
      <ul>{groups.filter((g) => g.reading).map(link)}</ul>
      {stopped.length > 0 && (
        <>
          <h3>Not reading</h3>
          <ul>{stopped.map(link)}</ul>
        </>
      )}
    </nav>
  );
}

/** Choosing whom to write to, and the first message to them. */
function NewMessage() {
  const atOnce = useAtOnce();
  const { people, toggle, text, setText, known, error, saving, canSend, send } = useNewMessage();
  return (
    <form
      className="compose readers"
      data-testid="new-message"
      aria-busy={saving}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <h2>New message</h2>
      {people.length === 0 ? (
        <p className="muted small">You need a connection to write to. Add one first.</p>
      ) : (
        <fieldset disabled={saving}>
          <legend className="small">Who it is for. Everyone you choose sees who else it is for.</legend>
          {people.map((p) => (
            <PersonBox
              key={p.publicKey}
              name={p.name}
              chosen={p.chosen}
              disabled={p.why !== undefined}
              note={p.why}
              onToggle={() => toggle(p.publicKey)}
            />
          ))}
        </fieldset>
      )}
      <div role="status" className="small">
        {known !== undefined && (
          <p>
            {known.reading
              ? "You already have messages with exactly these people. This will be one more of them."
              : "You stopped reading the group with exactly these people. Read it again to write there."}{" "}
            <a href={groupPage(known.id)}>Open the group</a>
          </p>
        )}
      </div>
      <textarea
        aria-label="New message"
        value={text}
        onChange={(e) => setText(e.target.value)}
        readOnly={saving}
        rows={3}
        placeholder="Write a message. Markdown works."
      />
      <p className="warning small">{PRIVATE_WARNING}</p>
      <p className="muted small">{GROUP_NOTE}</p>
      <ErrorText error={error} />
      <div className="row">
        <button type="submit" disabled={!canSend}>
          {saving ? "Saving…" : "Send"}
        </button>
        <span className="muted small">
          {atOnce ? "Signed, saved and published at once." : 'Signed and saved. They get it once you press "Publish".'}
        </span>
      </div>
    </form>
  );
}
