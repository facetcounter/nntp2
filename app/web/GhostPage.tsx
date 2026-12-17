/** The people one connection answers or follows, and you do not. */
import { useEffect, useId, useRef, useState } from "react";
import type { Answers, FollowerView, GhostView } from "../types.ts";
import { followedThemSince, knowsThem } from "../../src/trust.ts";
import { day, ErrorText, Notice, PublicKey, when } from "./common.tsx";
import { followerName } from "./Ghost.tsx";
import { everyVersion } from "./itemKey.ts";
import { shortKey } from "./names.ts";
import { useGhosts, usePreviewGhost } from "./queries.ts";
import { TellHost, TOLD } from "./TellHost.tsx";
import { Item, Thread, threadKey } from "./Thread.tsx";
import { useCopy } from "./useCopy.ts";
import { useFeedActions } from "./useFeedActions.ts";
import { PAGES } from "./usePage.ts";
import { useToldOnce } from "./useToldOnce.ts";

/** What `who` has a ghost down as. Every name is said to be the follower's. */
export function followsThem(who: string, { handle, alias }: Pick<FollowerView, "handle" | "alias">): string {
  if (handle === undefined)
    return alias === undefined ? `${who} follows them.` : `${who} follows them, and calls them ${alias}.`;
  return alias === undefined
    ? `${who} follows them as ${handle}.`
    : `${who} follows them as ${handle}, and calls them ${alias}.`;
}

/** What `who` says about a ghost, after whether they follow them: how well they know them, and since when. */
export function howWell(who: string, { trust, since }: Pick<FollowerView, "trust" | "since">): string[] {
  return [
    ...(trust === undefined ? [] : [knowsThem(who, trust)]),
    ...(since === undefined ? [] : [followedThemSince(who, day(since))]),
  ];
}

/** How often `who` answered `whom`, and when, as the items claim. */
export function answersInWords(who: string, whom: string, { count, first, latest }: Answers): string {
  const often = count === 1 ? "1 time" : `${count} times`;
  const at = first === latest ? `on ${when(first!)}` : `between ${when(first!)} and ${when(latest!)}`;
  return `${who} answered ${whom} ${often}, ${at}.`;
}

/** `ghost` is the one the link was to, which gets the focus instead of the heading. */
export function GhostPage({ connection, ghost }: { connection: string; ghost: string | undefined }) {
  const { data, error } = useGhosts(connection);
  const { actions, notice, error: refused, heading } = useFeedActions();
  useEffect(() => {
    heading.current?.focus();
  }, [heading]);
  const who = data?.connection.name ?? shortKey(connection);
  return (
    <section className="card">
      <p className="small">
        <a href={PAGES.feed}>Back to the feed</a>
      </p>
      <h2 ref={heading} tabIndex={-1}>
        People {who} answers or follows that you do not
      </h2>
      <p className="muted small">
        These are ghosts: you see nothing of theirs in your feed. Every name here is what a connection of yours calls
        them, and not proof of who they are.
      </p>
      <ErrorText error={refused ?? error} />
      <Notice>{notice}</Notice>
      {data?.ghosts.length === 0 && <p className="muted">There is nobody.</p>}
      {data?.ghosts.map((g) => (
        <Ghost key={g.publicKey} who={who} ghost={g} wanted={g.publicKey === ghost} actions={actions} />
      ))}
    </section>
  );
}

function Ghost(props: {
  /** What you call the connection. */
  who: string;
  ghost: GhostView;
  wanted: boolean;
  actions: ReturnType<typeof useFeedActions>["actions"];
}) {
  const { who, ghost, wanted, actions } = props;
  const { publicKey, line, others, answered, answers, threads, copiedFrom, problem } = ghost;
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);
  const { result, copy } = useCopy(publicKey);
  useEffect(() => {
    if (wanted) heading.current?.focus();
  }, [wanted]);
  return (
    <section className="ghost" aria-labelledby={id} data-testid="ghost">
      <h3 ref={heading} id={id} tabIndex={-1}>
        <PublicKey id={publicKey} />
      </h3>
      <p>
        {line === undefined
          ? `${who} does not follow them.`
          : [followsThem(who, line), ...howWell(who, line)].join(" ")}
      </p>
      {others.map((other) => (
        <p key={other.publicKey}>
          {[followsThem(followerName(other), other), ...howWell(followerName(other), other)].join(" ")}
        </p>
      ))}
      {answered.count > 0 && <p>{answersInWords(who, "them", answered)}</p>}
      {answers.count > 0 && <p>{answersInWords("They", who, answers)}</p>}
      <dl className="small">
        {line !== undefined && (
          <>
            <dt>Location</dt>
            <dd>
              <code>{line.location}</code>
            </dd>
            <dt>Type</dt>
            <dd>{line.type}</dd>
          </>
        )}
        {copiedFrom !== undefined && copiedFrom !== line?.location && (
          <>
            <dt>Read from</dt>
            <dd>
              <code>{copiedFrom}</code>
            </dd>
          </>
        )}
      </dl>
      {problem !== undefined && <p className="warning small">{problem}</p>}
      <div className="row">
        <button className="secondary small" onClick={copy}>
          Copy public key
        </button>
        {threads.length > 0 && (
          <button className="secondary small" aria-expanded={open} onClick={() => setOpen(!open)}>
            Show {who}'s answers
          </button>
        )}
      </div>
      <Notice className="muted">
        {result === "copied" && "Copied."}
        {result === "failed" && `Your browser did not allow it. The key is ${publicKey}`}
      </Notice>
      {open && (
        <ul className="posts">
          {threads.map((t) => (
            <Thread key={threadKey(t)} thread={t} depth={0} actions={actions} />
          ))}
        </ul>
      )}
      <Preview ghost={ghost} />
    </section>
  );
}

/** Their public posts, once the user asks for them. */
function Preview({ ghost: { publicKey, located } }: { ghost: GhostView }) {
  const preview = usePreviewGhost();
  const told = useToldOnce(TOLD, () => preview.mutate(publicKey));
  if (!located) return <p className="muted small">None of your connections says where they publish.</p>;
  const posts = preview.data?.posts;
  return (
    <>
      <div className="row">
        <button
          className="secondary small"
          aria-disabled={preview.isPending}
          onClick={() => {
            if (!preview.isPending) told.start();
          }}
        >
          {preview.isPending ? "Reading…" : "Preview their posts"}
        </button>
      </div>
      <Notice className="muted">{posts?.length === 0 && "They have no public posts."}</Notice>
      <ErrorText error={preview.error} />
      {posts !== undefined && posts.length > 0 && (
        <ul className="posts" data-testid="preview">
          {posts.map((post) => (
            <li key={everyVersion(post)}>
              <Item item={post} />
            </li>
          ))}
        </ul>
      )}
      <TellHost {...told} />
    </>
  );
}
