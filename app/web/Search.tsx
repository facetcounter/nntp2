/** The box in the top row, and the page of what matches the words in it. */
import { useRef, useState } from "react";
import type { SearchKind } from "../types.ts";
import { Author } from "./Author.tsx";
import { content, thenToTop } from "./focus.ts";
import { everyVersion } from "./itemKey.ts";
import { connectionName } from "./names.ts";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { itemPage, searchPage } from "./usePage.ts";
import { type Result, useResults, useSearchBox, withTagAdded } from "./useSearch.ts";
import { useSlashKey } from "./useSlashKey.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Time } from "./ui/Time.tsx";

/** What to call one of each kind, and several. */
const KINDS: Readonly<Record<SearchKind, readonly [one: string, several: string]>> = {
  post: ["Post", "Posts"],
  reply: ["Reply", "Replies"],
  offer: ["Offer", "Offers"],
  event: ["Event", "Events"],
  photo: ["Photo", "Photos"],
  message: ["Message", "Messages"],
};

export function SearchBox() {
  const { value, type, now } = useSearchBox();
  const box = useRef<HTMLInputElement>(null);
  useSlashKey(box);
  return (
    <search className="search">
      <input
        ref={box}
        type="search"
        aria-label="Search"
        placeholder="Search"
        value={value}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          // Not the Enter that ends a word in an input method.
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          now();
          content()?.focus();
        }}
      />
    </search>
  );
}

/** What matches `words`, among what the chosen connections wrote when some are chosen. */
export function SearchPage({ words, filter }: { words: string; filter: ConnectionFilter }) {
  const { chosen, clear } = filter;
  const [kind, setKind] = useState<SearchKind>();
  const by = chosen.map((c) => c.connection.publicKey);
  const { kinds, only, results, found, reading, error } = useResults(words, by, kind);
  return (
    <Section label="Search">
      <ErrorText error={error} />
      <Notice>
        {chosen.length > 0 && (
          <>
            Only what {new Intl.ListFormat(undefined, { type: "disjunction" }).format(chosen.map(connectionName))}{" "}
            wrote. <Act onClick={thenToTop(clear)}>Show all</Act>
          </>
        )}
      </Notice>
      {kinds.length > 0 && (
        <Actions>
          <Act aria-pressed={only === undefined} onClick={() => setKind(undefined)}>
            All
          </Act>
          {kinds.map((k) => (
            <Act key={k.kind} aria-pressed={only === k.kind} onClick={() => setKind(k.kind)}>
              {KINDS[k.kind][1]} {k.count.toLocaleString()}
            </Act>
          ))}
        </Actions>
      )}
      <Notice>{results && !(found === 0 && reading) && howMany(found, results.length)}</Notice>
      {results !== undefined && results.length > 0 && (
        <Rows ordered aria-label="Results">
          {results.map((r) => (
            <li key={everyVersion(r)}>
              <Found result={r} words={words} />
            </li>
          ))}
        </Rows>
      )}
    </Section>
  );
}

function howMany(found: number, shown: number): string {
  if (found === 0) return "Nothing found.";
  if (found === shown) return `${found.toLocaleString()} found`;
  return `Showing the latest ${shown} of ${found.toLocaleString()}. Add a word to see fewer.`;
}

function Found({ result, words }: { result: Result; words: string }) {
  const { kind, name, author, created, title, line, tags } = result;
  const opens = itemPage(everyVersion(result));
  return (
    <div className="found">
      <Meta>
        {KINDS[kind][0]}
        {result.private && (
          <>
            {" · "}
            <strong>Private</strong>
          </>
        )}
        {" · "}
        <Author name={name} publicKey={author} /> · <Time at={created} />
        {tags.length > 0 && " ·"}
        {tags.map((tag) => (
          <Tag key={tag} tag={tag} words={words} />
        ))}
      </Meta>
      {title !== undefined && (
        <a className="opens" href={opens}>
          <strong>{title}</strong>
        </a>
      )}
      {title === undefined ? (
        // An image alone has no words.
        <a className="opens" href={opens}>
          {line === "" ? "No text" : <Line result={result} />}
        </a>
      ) : (
        line !== "" && (
          <p>
            <Line result={result} />
          </p>
        )
      )}
    </div>
  );
}

/** A tag of a result, which adds itself to the search unless it is there already. */
function Tag({ tag, words }: { tag: string; words: string }) {
  const added = withTagAdded(words, tag);
  return (
    <>
      {" "}
      {added === undefined ? (
        `#${tag}`
      ) : (
        <a className="tag" href={searchPage(added)}>
          #{tag}
        </a>
      )}
    </>
  );
}

/** The line of a result, with each place that matched marked. */
function Line({ result: { line, marks } }: { result: Result }) {
  return (
    <>
      {marks.map(([start, end], i) => (
        <span key={start}>
          {line.slice(marks[i - 1]?.[1] ?? 0, start)}
          <mark>{line.slice(start, end)}</mark>
        </span>
      ))}
      {line.slice(marks.at(-1)?.[1] ?? 0)}
    </>
  );
}
