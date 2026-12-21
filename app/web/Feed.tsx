import { useState } from "react";
import type { MotionView, ThreadView } from "../types.ts";
import { Moved } from "./Follow.tsx";
import { involves } from "./involves.ts";
import { connectionName } from "./names.ts";
import { useFeed, useFetches } from "./queries.ts";
import { PAGES } from "./usePage.ts";
import { Thread, threadKey } from "./Thread.tsx";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { useFeedActions } from "./useFeedActions.ts";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Notice } from "./ui/Notice.tsx";

/** What each home calls itself, and what it says when it is empty. */
const WORDS = {
  posts: { heading: "Feed", none: "No posts yet." },
  votes: { heading: "Votes", none: "No votes yet." },
} as const;

/**
 * The threads from your tree and your connections' trees, or those the chosen
 * connections are part of. `kind` says which home this is: the votes, or
 * everything else. The posts say that a vote waits, and lead to the votes.
 */
export function Feed({ filter, kind }: { filter: ConnectionFilter; kind: keyof typeof WORDS }) {
  const { data: feed, error } = useFeed();
  const { actions, notice, error: refused, heading } = useFeedActions();
  const { people } = filter;
  const threads = feed?.threads.filter((t) => (t.motion !== undefined) === (kind === "votes"));
  const isShown = (t: ThreadView) => people.size === 0 || involves(t, people);
  const noneShown = threads?.some(isShown) === false;
  return (
    <section className="card">
      <div className="row spread">
        <h2 ref={heading} tabIndex={-1}>
          {WORDS[kind].heading}
        </h2>
        {/* Here and not among the connections: you are not one of them. */}
        <button
          className="choose"
          aria-pressed={filter.you}
          title="Show only threads you are part of"
          onClick={filter.toggleYou}
        >
          Only mine
        </button>
      </div>
      {kind === "posts" && <Moved />}
      {feed !== undefined && <Waiting threads={feed.threads} here={kind === "votes"} />}
      <Filtered filter={filter} />
      <ErrorText error={refused ?? error} />
      <Notice>{notice}</Notice>
      {noneShown && <p className="muted">{people.size === 0 ? WORDS[kind].none : "Nothing from them yet."}</p>}
      {threads !== undefined && threads.length > 0 && (
        <ul className="posts" hidden={noneShown}>
          {/* Hidden and not taken out, so that a reply or an edit being written in one is still there afterwards. */}
          {threads.map((t) => (
            <Thread key={threadKey(t)} thread={t} depth={0} actions={actions} hidden={!isShown(t)} />
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The votes that wait for the user, to vote or to sign, each leading to it:
 * to its place when `here`, among the votes, and to the votes from the posts.
 * "Not now" hides them until the next fetch.
 */
function Waiting({ threads, here }: { threads: readonly ThreadView[]; here: boolean }) {
  const fetches = useFetches();
  const [hiddenAt, setHiddenAt] = useState<number>();
  const waiting = threads.flatMap(({ motion }): MotionView[] => (motion?.todo === undefined ? [] : [motion]));
  if (waiting.length === 0 || hiddenAt === fetches) return null;
  const go = (key: string) => {
    const card = document.getElementById(`motion-${key}`);
    card?.scrollIntoView({ block: "center" });
    card?.focus();
  };
  return (
    <div className="waiting small" data-testid="waiting">
      <ul>
        {waiting.map((m) => (
          <li key={m.key}>
            {m.todo === "vote" ? "A vote waits for you: " : "A result waits for your signature: "}
            {here ? (
              <button className="link" onClick={() => go(m.key)}>
                {m.title}
              </button>
            ) : (
              <a href={PAGES.votes}>{m.title}</a>
            )}
          </li>
        ))}
      </ul>
      <button className="link small" onClick={() => setHiddenAt(fetches)}>
        Not now
      </button>
    </div>
  );
}

/** Says whose threads the feed is showing, when it is not showing all of them. */
function Filtered({ filter }: { filter: ConnectionFilter }) {
  const names = new Intl.ListFormat(undefined, { type: "disjunction" }).format([
    ...(filter.you ? ["you"] : []),
    ...filter.chosen.map(connectionName),
  ]);
  return (
    <div role="status" className="small">
      {(filter.you || filter.chosen.length > 0) && (
        <p className="row spread filtered">
          <span>Only threads that {names} posted or took part in.</span>
          <button className="link small" onClick={filter.clear}>
            Show all
          </button>
        </p>
      )}
    </div>
  );
}
