import { useState } from "react";
import { withTag } from "../../src/feed.ts";
import { useFeed } from "./queries.ts";
import { Thread, threadKey } from "./Thread.tsx";
import { useFeedActions } from "./useFeedActions.ts";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";

/** The page of one tag: each thread in the feed that has it anywhere, whole. Whichever connections are chosen, it has them all. */
export function TagPage({ tag }: { tag: string }) {
  const { data: feed, error } = useFeed();
  const { actions, notice, error: refused, heading } = useFeedActions();
  const tagged = new Set(feed && withTag(feed, tag).threads.map(threadKey));
  const [had, setHad] = useState<ReadonlySet<string>>(tagged);
  if (!tagged.isSubsetOf(had)) setHad(had.union(tagged));
  // One that lost the tag is hidden and not taken out, so that a reply being written in it is still there.
  const threads = feed?.threads.filter((t) => had.has(threadKey(t))) ?? [];
  return (
    <Section label={`#${tag}`} heading={heading}>
      <ErrorText error={refused ?? error} />
      <Notice>{notice}</Notice>
      {feed !== undefined && tagged.size === 0 && <Meta>Nothing you read has this tag.</Meta>}
      {threads.length > 0 && (
        <Rows data-testid="threads" hidden={tagged.size === 0}>
          {threads.map((t) => (
            <Thread key={threadKey(t)} thread={t} depth={0} actions={actions} hidden={!tagged.has(threadKey(t))} />
          ))}
        </Rows>
      )}
    </Section>
  );
}
