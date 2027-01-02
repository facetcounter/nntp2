import { useMemo } from "react";
import { tagsOf } from "../../src/feed.ts";
import { tagUse } from "../../src/tags.ts";
import { useFeed, useGroups } from "./queries.ts";
import { tagPage } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";

/** Every tag in the feed and the messages, each a link to its page. Whichever connections are chosen, it counts them all, as that page does. */
export function TagsPage() {
  const { data: feed, error: noFeed } = useFeed();
  const { data: messages, error: noGroups } = useGroups();
  // The rest does not wait for the messages, which take longer to read the first time.
  const tags = useMemo(() => feed && tagsOf(feed, messages?.groups ?? []), [feed, messages]);
  return (
    <Section label="Tags">
      <ErrorText error={noFeed ?? noGroups} />
      {/* Only once both are read: while one is not, or cannot be, nobody knows. */}
      {tags?.length === 0 && messages !== undefined && <Meta>Nothing you read has a tag.</Meta>}
      {tags !== undefined && tags.length > 0 && (
        <Rows ordered aria-label="Tags">
          {tags.map((used) => (
            <Row
              key={used.tag}
              start={<Act href={tagPage(used.tag)}>#{used.tag}</Act>}
              end={<Meta>{tagUse(used)}</Meta>}
            />
          ))}
        </Rows>
      )}
    </Section>
  );
}
