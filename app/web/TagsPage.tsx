import { useMemo } from "react";
import { tagsOf } from "../../src/feed.ts";
import { tagUse } from "../../src/tags.ts";
import { useFeed } from "./queries.ts";
import { tagPage } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";

/** Every tag in the feed, each a link to its page. Whichever connections are chosen, it counts them all, as that page does. */
export function TagsPage() {
  const { data: feed, error } = useFeed();
  const tags = useMemo(() => feed && tagsOf(feed), [feed]);
  return (
    <Section label="Tags">
      <ErrorText error={error} />
      {tags?.length === 0 && <Meta>Nothing you read has a tag.</Meta>}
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
