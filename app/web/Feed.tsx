import type { ThreadView } from "../types.ts";
import { ErrorText, Notice } from "./common.tsx";
import { Moved } from "./Follow.tsx";
import { involves } from "./involves.ts";
import { connectionName } from "./names.ts";
import { useFeed } from "./queries.ts";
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
