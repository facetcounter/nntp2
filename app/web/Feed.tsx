import type { MotionView, ThreadView } from "../types.ts";
import { Moved } from "./Follow.tsx";
import { thenToTop } from "./focus.ts";
import { involves } from "./involves.ts";
import { sameItem } from "./itemKey.ts";
import { itemsIn } from "./itemsIn.ts";
import { connectionName } from "./names.ts";
import { useFeed } from "./queries.ts";
import { PAGES, useOpenItem } from "./usePage.ts";
import { Thread, threadKey } from "./Thread.tsx";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { useFeedActions } from "./useFeedActions.ts";
import { useNotNow } from "./useNotNow.ts";
import { Act } from "./ui/Act.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";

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
  const open = useOpenItem();
  const threads = feed?.threads.filter((t) => (t.motion !== undefined) === (kind === "votes"));
  // The thread of an item that a link opened shows whoever is chosen.
  const isOpen = (t: ThreadView) =>
    open !== undefined && Array.from(itemsIn([t])).some(({ item }) => sameItem(item.key, open));
  const isShown = (t: ThreadView) => people.size === 0 || involves(t, people) || isOpen(t);
  const noneShown = threads?.some(isShown) === false;
  return (
    <Section
      label={WORDS[kind].heading}
      heading={heading}
      // Here and not among the connections: you are not one of them.
      actions={
        <Act aria-pressed={filter.you} title="Show only threads you are part of" onClick={filter.toggleYou}>
          Only mine
        </Act>
      }
    >
      {kind === "posts" && <Moved />}
      {feed !== undefined && <Waiting threads={feed.threads} here={kind === "votes"} />}
      <Filtered filter={filter} />
      <ErrorText error={refused ?? error} />
      <Notice>{notice}</Notice>
      {noneShown && <Meta>{people.size === 0 ? WORDS[kind].none : "Nothing from them yet."}</Meta>}
      {threads !== undefined && threads.length > 0 && (
        <Rows data-testid="threads" hidden={noneShown}>
          {/* Hidden and not taken out, so that a reply or an edit being written in one is still there afterwards. */}
          {threads.map((t) => (
            <Thread key={threadKey(t)} thread={t} depth={0} actions={actions} hidden={!isShown(t)} />
          ))}
        </Rows>
      )}
    </Section>
  );
}

/**
 * The votes that wait for the user, to vote or to sign, each leading to it:
 * to its place when `here`, among the votes, and to the votes from the posts.
 * "Not now" hides them for a day, or until another waits.
 */
function Waiting({ threads, here }: { threads: readonly ThreadView[]; here: boolean }) {
  const waiting = threads.flatMap(({ motion }): MotionView[] => (motion?.todo === undefined ? [] : [motion]));
  // One that waited for a vote and then waits for a signature is something new.
  const { hidden, notNow } = useNotNow(
    "nntp2-votes-not-now",
    waiting.map((m) => `${m.todo} ${m.key}`),
  );
  if (waiting.length === 0 || hidden) return null;
  const go = (key: string) => {
    const card = document.getElementById(`motion-${key}`);
    card?.scrollIntoView({ block: "center" });
    card?.focus();
  };
  return (
    <div data-testid="waiting">
      <Status kind="waits" action={<Act onClick={thenToTop(notNow)}>Not now</Act>}>
        {waiting.map((m) => (
          <p key={m.key}>
            {m.todo === "vote" ? "A vote waits for you: " : "A result waits for your signature: "}
            {here ? <Act onClick={() => go(m.key)}>{m.title}</Act> : <Act href={PAGES.votes}>{m.title}</Act>}
          </p>
        ))}
      </Status>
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
    <Notice>
      {(filter.you || filter.chosen.length > 0) && (
        <>
          Only threads that {names} posted or took part in. <Act onClick={thenToTop(filter.clear)}>Show all</Act>
        </>
      )}
    </Notice>
  );
}
