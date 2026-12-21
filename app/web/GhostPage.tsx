/** The people one connection answers or follows, and you do not. */
import { useEffect, useId, useRef, useState } from "react";
import type { Answers, GhostView } from "../types.ts";
import { knowsThem } from "../../src/trust.ts";
import { setLineField } from "../../src/connectionline.ts";
import { day, when } from "./common.tsx";
import { AddConnection } from "./Connections.tsx";
import { followerName } from "./Ghost.tsx";
import { everyVersion } from "./itemKey.ts";
import { shortKey } from "./names.ts";
import { useGhosts, usePreviewGhost } from "./queries.ts";
import { TellHost } from "./AskFirst.tsx";
import { Item, Thread, threadKey } from "./Thread.tsx";
import { useCopy } from "./useCopy.ts";
import { useFeedActions } from "./useFeedActions.ts";
import { ghostsPage, PAGES } from "./usePage.ts";
import { useAskFirst } from "./useAskFirst.ts";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Notice } from "./ui/Notice.tsx";
import { PublicKey } from "./ui/PublicKey.tsx";

/** Since when a connection of yours has followed a ghost, under the connection's name. */
export const connectedSince = (since: string): string => `Connected since ${day(since)}`;

/** How often `who` answered `whom`, and when, as the items claim. */
export function answersInWords(who: string, whom: string, { count, first, latest }: Answers): string {
  const often = count === 1 ? "1 time" : `${count} times`;
  const at = first === latest ? `on ${when(first!)}` : `between ${when(first!)} and ${when(latest!)}`;
  return `${who} answered ${whom} ${often}, ${at}.`;
}

/**
 * `ghost` is the one the link was to. Only that one shows, with the focus and
 * a link to all of them. All show when it is not among them.
 */
export function GhostPage({ connection, ghost }: { connection: string; ghost: string | undefined }) {
  const { data, error } = useGhosts(connection);
  const one = data?.ghosts.find((g) => g.publicKey === ghost);
  const shown = one === undefined ? data?.ghosts : [one];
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
      {one !== undefined && data!.ghosts.length > 1 && (
        <p className="small">
          <a href={ghostsPage(connection)}>Show all {data!.ghosts.length} people</a>
        </p>
      )}
      {shown?.map((g) => (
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
  const [adding, setAdding] = useState(false);
  const preview = usePreviewGhost();
  const told = useAskFirst("ghosts", () => preview.mutate(publicKey));
  useEffect(() => {
    if (wanted) heading.current?.focus();
  }, [wanted]);
  return (
    <section className="ghost" aria-labelledby={id} data-testid="ghost">
      <div className="ghost-top">
        {/* The handle they chose, as the connection's line has it. */}
        <h3 ref={heading} id={id} tabIndex={-1}>
          {line?.handle ?? <PublicKey id={publicKey} />}
        </h3>
        <div className="row">
          {ghost.located && (
            <button
              className="secondary small"
              aria-disabled={preview.isPending}
              onClick={() => {
                if (!preview.isPending) told.start();
              }}
            >
              {preview.isPending ? "Reading…" : "Preview their posts"}
            </button>
          )}
          {line !== undefined && (
            <button className="small" onClick={() => setAdding(true)}>
              Connect
            </button>
          )}
        </div>
      </div>
      <Key publicKey={publicKey} />
      <h4>Mutual connections</h4>
      <div className="mutual">
        <Mutual
          name={who}
          follows={line !== undefined}
          since={line?.since}
          stats={[
            ...(line?.trust === undefined ? [] : [knowsThem(who, line.trust)]),
            ...(answered.count > 0 ? [answersInWords(who, "them", answered)] : []),
            ...(answers.count > 0 ? [answersInWords("They", who, answers)] : []),
          ]}
        />
        {others.map((other) => (
          <Mutual
            key={other.publicKey}
            name={followerName(other)}
            follows
            since={other.since}
            stats={other.trust === undefined ? [] : [knowsThem(followerName(other), other.trust)]}
          />
        ))}
      </div>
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
        {threads.length > 0 && (
          <button className="secondary small" aria-expanded={open} onClick={() => setOpen(!open)}>
            Show {who}'s answers
          </button>
        )}
      </div>
      {open && (
        <ul className="posts">
          {threads.map((t) => (
            <Thread key={threadKey(t)} thread={t} depth={0} actions={actions} />
          ))}
        </ul>
      )}
      <Previewed located={ghost.located} preview={preview} />
      <TellHost asked={told} />
      {adding && line !== undefined && (
        <Dialog title="Add connection" onClose={() => setAdding(false)}>
          <AddConnection
            line={setLineField(setLineField("", "key", publicKey), "location", line.location)}
            dismiss="Cancel"
            onDone={() => setAdding(false)}
          />
        </Dialog>
      )}
    </section>
  );
}

/**
 * One connection of yours who follows a ghost, or answers them: the name you
 * have for the connection, since when they have followed the ghost, and what
 * else is known of the two.
 */
function Mutual(props: { name: string; follows: boolean; since: string | undefined; stats: readonly string[] }) {
  const { name, follows, since, stats } = props;
  return (
    <div className="card small" data-testid="mutual">
      <strong>{name}</strong>
      {!follows && <div className="muted">Does not follow them</div>}
      {since !== undefined && <div className="muted">{connectedSince(since)}</div>}
      {stats.length > 0 && (
        <ul>
          {stats.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The start of someone's public key, with a button that copies all of it and one that shows all of it. */
function Key({ publicKey }: { publicKey: string }) {
  const [whole, setWhole] = useState(false);
  const { result, copy } = useCopy(publicKey);
  return (
    <div className="key-line small">
      <code className="public-key">{whole ? publicKey : shortKey(publicKey)}</code>
      <button className="link small" aria-label="Copy public key" onClick={copy}>
        Copy
      </button>
      <button
        className="link small"
        aria-label="Show the whole public key"
        aria-pressed={whole}
        onClick={() => setWhole(!whole)}
      >
        {whole ? "Hide" : "Show"}
      </button>
      <Notice>
        {result === "copied" && "Copied."}
        {result === "failed" && `Your browser did not allow it. The key is ${publicKey}`}
      </Notice>
    </div>
  );
}

/** Their public posts, once the user asks for them with the button at the top. */
function Previewed({ located, preview }: { located: boolean; preview: ReturnType<typeof usePreviewGhost> }) {
  if (!located) return <p className="muted small">None of your connections says where they publish.</p>;
  const posts = preview.data?.posts;
  return (
    <>
      <Notice>{posts?.length === 0 && "They have no public posts."}</Notice>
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
    </>
  );
}
