import { useState } from "react";
import { messagesWithTag, withTag } from "../../src/feed.ts";
import { startOfText } from "../../src/links.ts";
import { personName } from "../../src/privacy.ts";
import type { Feed, GroupView, ItemView } from "../types.ts";
import { Author } from "./Author.tsx";
import { everyVersion } from "./itemKey.ts";
import { useFeed, useGroups, useStatus } from "./queries.ts";
import { Thread, threadKey } from "./Thread.tsx";
import { useFeedActions } from "./useFeedActions.ts";
import { itemPage, PAGES } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Time } from "./ui/Time.tsx";

/**
 * The page of one tag: each thread in the feed that has it anywhere, whole, and under them a link to each photo, offer,
 * event and message that has it. Whichever connections are chosen, it has them all.
 */
export function TagPage({ tag }: { tag: string }) {
  const { data: feed, error: noFeed } = useFeed();
  const { data: messages, error: noGroups } = useGroups();
  const handle = useStatus().data?.profile?.handle;
  const { actions, notice, error: refused, heading } = useFeedActions();
  const under = feed && withTag(feed, tag);
  const tagged = new Set(under?.threads.map(threadKey));
  const apart = [...(under === undefined ? [] : linksOf(under)), ...messageLinks(messages?.groups ?? [], tag, handle)];
  const [had, setHad] = useState<ReadonlySet<string>>(tagged);
  if (!tagged.isSubsetOf(had)) setHad(had.union(tagged));
  // One that lost the tag is hidden and not taken out, so that a reply being written in it is still there.
  const threads = feed?.threads.filter((t) => had.has(threadKey(t))) ?? [];
  return (
    <Section label={`#${tag}`} heading={heading} actions={<Act href={PAGES.tags}>All tags</Act>}>
      <ErrorText error={refused ?? noFeed ?? noGroups} />
      <Notice>{notice}</Notice>
      {/* Only once both are read: while one is not, or cannot be, nobody knows. */}
      {feed !== undefined && messages !== undefined && tagged.size === 0 && apart.length === 0 && (
        <Meta>Nothing you read has this tag.</Meta>
      )}
      {threads.length > 0 && (
        <Rows data-testid="threads" hidden={tagged.size === 0}>
          {threads.map((t) => (
            <Thread key={threadKey(t)} thread={t} depth={0} actions={actions} hidden={!tagged.has(threadKey(t))} />
          ))}
        </Rows>
      )}
      {apart.length > 0 && (
        <Rows aria-label="Photos, offers, events and messages">
          {apart.map(({ kind, item, words }) => (
            <Row
              key={item.key}
              start={
                <Meta>
                  {kind} · <Author name={item.name} publicKey={item.author} /> · <Time at={item.created} /> ·{" "}
                  <a href={itemPage(everyVersion(item))}>{words}</a>
                </Meta>
              }
            />
          ))}
        </Rows>
      )}
    </Section>
  );
}

interface Link {
  readonly kind: string;
  readonly item: Pick<ItemView, "key" | "author" | "name" | "created">;
  readonly words: string;
}

/** What each photo, offer and event of `feed` is, and the words that lead to it. */
function linksOf({ photos, offers, events }: Feed): Link[] {
  const titled = (kind: string) => (one: { readonly item: ItemView }) => ({
    kind,
    item: one.item,
    words: one.item.title ?? "No title",
  });
  return [
    ...photos.map(({ item, caption, alt }) => ({ kind: "Photo", item, words: caption.trim() || alt || "No caption" })),
    ...offers.map(titled("Offer")),
    ...events.map(titled("Event")),
  ];
}

/** The same for each message with `tag`. A group names everyone in it but the user, whose name is `handle`. */
const messageLinks = (groups: readonly GroupView[], tag: string, handle: string | undefined): Link[] =>
  messagesWithTag(groups, tag).map(({ group, message: { key, author, mine, created, text } }) => {
    const person = group.people.find((p) => p.publicKey === author);
    const name = mine ? handle : person && personName(person);
    const item = { key, author, created, ...(name === undefined ? {} : { name }) };
    return { kind: "Message", item, words: startOfText(text, true) || "No text" };
  });
