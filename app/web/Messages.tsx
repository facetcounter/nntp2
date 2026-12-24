/** The page of messages: your groups, and beside them the one that is open, or a new message. */
import { useLayoutEffect, useRef } from "react";
import { GROUP_NOTE, groupName, PRIVATE_WARNING } from "../../src/privacy.ts";
import type { GroupView } from "../types.ts";
import { content, moveFocus } from "./focus.ts";
import { Group } from "./Group.tsx";
import { useAtOnce, useGroups } from "./queries.ts";
import { PersonBox } from "./Readers.tsx";
import { useNewMessage } from "./useNewMessage.ts";
import { groupPage, PAGES, useOpenItem } from "./usePage.ts";
import { useVisited } from "./useVisited.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choices } from "./ui/Choices.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";
import { Time } from "./ui/Time.tsx";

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
  // A message that a search opened has the focus by then, and keeps it.
  const toMessage = useOpenItem() !== undefined;
  useLayoutEffect(() => {
    if (was.current !== open && !toMessage) moveFocus(pane.current, content());
    was.current = open;
  }, [open, toMessage]);
  return (
    <div className="messages">
      <GroupList groups={groups} open={open} shown={shown} />
      <div ref={pane}>
        <ErrorText error={error} />
        <div hidden={open !== undefined}>
          <NewMessage />
        </div>
        {data !== undefined && open !== undefined && !groups.some((g) => g.id === open) && (
          <Meta>There are no messages in that group here. Its last one may be removed, or not fetched yet.</Meta>
        )}
        {groups
          .filter((g) => visited.includes(g.id))
          .map((g) => (
            <Group key={g.id} group={g} shown={shown && g.id === open} />
          ))}
      </div>
    </div>
  );
}

function GroupList(props: { groups: readonly GroupView[]; open: string | undefined; shown: boolean }) {
  const { groups, open, shown } = props;
  const link = (g: GroupView) => {
    const last = g.messages.at(-1)?.created;
    return (
      <Row
        key={g.id}
        start={
          <Act href={groupPage(g.id)} aria-current={g.id === open ? "page" : undefined}>
            {groupName(g)}
          </Act>
        }
      >
        {last !== undefined && (
          <Meta>
            <Time at={last} />
          </Meta>
        )}
      </Row>
    );
  };
  const stopped = groups.filter((g) => !g.reading);
  return (
    <nav aria-label="Groups">
      <Section label="Messages">
        <Act href={PAGES.messages} aria-current={shown && open === undefined ? "page" : undefined}>
          New message
        </Act>
        {groups.length === 0 && <Meta>No messages yet.</Meta>}
        <Rows>{groups.filter((g) => g.reading).map(link)}</Rows>
      </Section>
      {stopped.length > 0 && (
        <Section label="Not reading" level={3}>
          <Rows>{stopped.map(link)}</Rows>
        </Section>
      )}
    </nav>
  );
}

/** Choosing whom to write to, and the first message to them. */
function NewMessage() {
  const atOnce = useAtOnce();
  const { people, toggle, text, setText, known, error, saving, canSend, send } = useNewMessage();
  return (
    <Section label="New message">
      <form
        className="compose"
        data-testid="new-message"
        aria-busy={saving}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {people.length === 0 ? (
          <Hint>You need a connection to write to. Add one first.</Hint>
        ) : (
          <Choices legend="Who it is for. Everyone you choose sees who else it is for." disabled={saving}>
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
          </Choices>
        )}
        <Notice>
          {known !== undefined && (
            <>
              {known.reading
                ? "You already have messages with exactly these people. This will be one more of them."
                : "You stopped reading the group with exactly these people. Read it again to write there."}{" "}
              <Act href={groupPage(known.id)}>Open the group</Act>
            </>
          )}
        </Notice>
        <textarea
          aria-label="New message"
          value={text}
          onChange={(e) => setText(e.target.value)}
          readOnly={saving}
          rows={3}
          placeholder="Write a message. Markdown works."
        />
        <Status kind="waits">{PRIVATE_WARNING}</Status>
        <Hint>{GROUP_NOTE}</Hint>
        <ErrorText error={error} />
        <Actions>
          <Button type="submit" disabled={!canSend}>
            {saving ? "Saving…" : "Send"}
          </Button>
          <Hint>
            {atOnce
              ? "Signed, saved and published at once."
              : 'Signed and saved. They get it once you press "Publish".'}
          </Hint>
        </Actions>
      </form>
    </Section>
  );
}
