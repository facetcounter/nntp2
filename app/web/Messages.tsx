/** The page of messages: your groups, and beside them the one that is open, or a new message. */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { GROUP_NOTE, groupLabel, PRIVATE_WARNING } from "../../src/privacy.ts";
import type { GroupView, ItemView } from "../types.ts";
import { content, moveFocus } from "./focus.ts";
import { Group } from "./Group.tsx";
import { People } from "./GroupTitle.tsx";
import { LinkFinder, LinkHint } from "./LinkFinder.tsx";
import { useAtOnce, useFeed, useGroups } from "./queries.ts";
import { ChoosePeople } from "./Readers.tsx";
import { sameItem } from "./itemKey.ts";
import { linkTo, privateWords, useLinkFinder } from "./useLinkFinder.ts";
import { groupOf, useNewMessage } from "./useNewMessage.ts";
import { groupPage, PAGES, takeAbout, useAskedAbout, useOpenItem } from "./usePage.ts";
import { type Start, useStart } from "./useStart.ts";
import { useVisited } from "./useVisited.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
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
  const start = useAsked();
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
          <NewMessage start={start} shown={shown && open === undefined} />
        </div>
        {data !== undefined && open !== undefined && !groups.some((g) => g.id === open) && (
          <Meta>There are no messages in that group here. Its last one may be removed, or not fetched yet.</Meta>
        )}
        {groups
          .filter((g) => visited.includes(g.id))
          .map((g) => (
            <Group
              key={g.id}
              group={g}
              shown={shown && g.id === open}
              start={start?.group === g.id ? start : undefined}
            />
          ))}
      </div>
    </div>
  );
}

/**
 * What "Message" on an offer or an event asked for, which is in the address: the
 * chat with its author, with a link to it in the box. Waits for the groups and
 * the feed, takes it out of the address, and opens the chat, or a new
 * message to the author when there is none. It writes nothing.
 */
function useAsked(): Start | undefined {
  const about = useAskedAbout();
  const { data } = useGroups();
  const { data: feed } = useFeed(about !== undefined);
  const [taken, setTaken] = useState<string>();
  const [start, setStart] = useState<Start>();
  // Undefined again once it is out of the address, so that a second press on the same offer is a new start.
  const ready = data === undefined || feed === undefined ? undefined : about;
  if (ready !== taken) {
    // React runs this component again at once, before it draws anything.
    setTaken(ready);
    if (ready !== undefined && data !== undefined && feed !== undefined) {
      const [to] = ready.split("/") as [string];
      const group = groupOf(data.groups, [to])?.id;
      const isIt = ({ item }: { item: ItemView }) => sameItem(item.key, ready);
      const event = feed.events.find(isIt)?.item;
      const item = event ?? feed.offers.find(isIt)?.item;
      // The user can choose other people for the message, who were not invited and would read a title.
      const called = item?.private ? privateWords(event === undefined ? "offer" : "event", item) : item?.title;
      // In a paragraph of its own it shows as a card.
      const words = called === undefined ? "" : `${linkTo(ready, called)}\n\n`;
      setStart({ to, words, ...(group === undefined ? {} : { group }) });
    }
  }
  const group = start?.group;
  useEffect(() => {
    if (taken !== undefined) takeAbout(taken, group === undefined ? PAGES.messages : groupPage(group));
  }, [taken, group]);
  return start;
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
            {groupLabel(g)}
          </Act>
        }
      >
        {g.title !== undefined && <People people={g.people} />}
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
function NewMessage({ start, shown }: { start: Start | undefined; shown: boolean }) {
  const atOnce = useAtOnce();
  const { people, toggle, text, setText, known, error, saving, canSend, send, begin, kept } = useNewMessage();
  const box = useStart(start?.group === undefined ? start : undefined, shown, begin);
  const finder = useLinkFinder({ box, text, setText, isPrivate: true });
  const hint = useId();
  const button = useRef<HTMLButtonElement>(null);
  // Once it is sent there is nothing to send, so the button that had the focus is disabled.
  useLayoutEffect(() => {
    if (text === "" && document.activeElement === button.current) box.current?.focus();
  }, [text, box]);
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
        <ChoosePeople
          people={people}
          toggle={toggle}
          legend="Who it is for. Everyone you choose sees who else it is for."
          none="You need a connection to write to. Add one first."
          disabled={saving}
        />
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
        <Notice kind="waits">
          {kept &&
            "You are writing another message here. Send it or empty the box, and then press “Message” there again."}
        </Notice>
        <textarea
          ref={box}
          aria-label="New message"
          aria-describedby={hint}
          value={text}
          onChange={finder.typed}
          readOnly={saving}
          rows={3}
          placeholder="Write a message. Markdown works."
        />
        <LinkHint id={hint} />
        <Status kind="waits">{PRIVATE_WARNING}</Status>
        <Hint>{GROUP_NOTE}</Hint>
        <ErrorText error={error} />
        <Actions>
          <Button ref={button} type="submit" busy={saving} waiting="Saving…" disabled={!canSend}>
            Send
          </Button>
          <LinkFinder finder={finder} disabled={saving} />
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
