import { useState } from "react";
import type { MotionView, ThreadView } from "../types.ts";
import { ErrorText, Notice } from "./common.tsx";
import { Moved } from "./Follow.tsx";
import { involves } from "./involves.ts";
import { connectionName } from "./names.ts";
import { useFeed, useFetches } from "./queries.ts";
import { Thread, threadKey } from "./Thread.tsx";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { useFeedActions } from "./useFeedActions.ts";

/** The threads from your tree and your connections' trees, or those the chosen connections are part of. */
export function Feed({ filter }: { filter: ConnectionFilter }) {
  const { data: feed, error } = useFeed();
  const { actions, notice, error: refused, heading } = useFeedActions();
  const people = new Set(filter.chosen.map((c) => c.connection.publicKey));
  const threads = feed?.threads;
  const isShown = (t: ThreadView) => people.size === 0 || involves(t, people);
  const noneShown = threads?.some(isShown) === false;
  return (
    <section className="card">
      <h2 ref={heading} tabIndex={-1}>
        Feed
      </h2>
      <Moved />
      {threads !== undefined && <Waiting threads={threads} />}
      <Filtered filter={filter} />
      <ErrorText error={refused ?? error} />
      <Notice>{notice}</Notice>
      {noneShown && <p className="muted">{people.size === 0 ? "No posts yet." : "Nothing from them yet."}</p>}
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

/** The votes that wait for the user, to vote or to sign, each leading to it. "Not now" hides them until the next fetch. */
function Waiting({ threads }: { threads: readonly ThreadView[] }) {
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
            <button className="link" onClick={() => go(m.key)}>
              {m.title}
            </button>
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
  const names = new Intl.ListFormat(undefined, { type: "disjunction" }).format(filter.chosen.map(connectionName));
  return (
    <div role="status" className="small">
      {filter.chosen.length > 0 && (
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
