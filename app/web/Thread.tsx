import { useLayoutEffect, useRef, useState } from "react";
import { whoCanRead } from "../../src/privacy.ts";
import type { ItemView, MissingView, MotionView, ThreadView } from "../types.ts";
import { Acknowledgements } from "./Acknowledgements.tsx";
import { CheckGhosts } from "./CheckGhosts.tsx";
import { when } from "./common.tsx";
import { moveFocus } from "./focus.ts";
import { GhostAuthor } from "./Ghost.tsx";
import { everyVersion, versionOf } from "./itemKey.ts";
import { Markdown } from "./Markdown.ts";
import { Motion } from "./Motion.tsx";
import { Own } from "./Own.tsx";
import { Respond } from "./Respond.tsx";
import { StandIn } from "./StandIn.tsx";
import { Trustmark, TrustmarkLines } from "./Trustmarks.tsx";
import type { FeedActions } from "./useFeedActions.ts";
import { Notice } from "./ui/Notice.tsx";
import { PublicKey } from "./ui/PublicKey.tsx";

/** Replies indent under their parent up to this depth, and no further. */
const MAX_INDENT = 4;

/** The same for every version of an item, so that an edit does not take the thread out and put in another. */
export function threadKey(t: ThreadView): string {
  return t.item === undefined ? t.missing!.ref : everyVersion(t.item);
}

/**
 * One item or placeholder, what it can do, and its replies under it.
 * `parentVersion` is the version shown of the item this replies to.
 */
export function Thread(props: {
  thread: ThreadView;
  depth: number;
  actions: FeedActions;
  parentVersion?: number;
  hidden?: boolean;
}) {
  const { thread, depth, actions, parentVersion } = props;
  // Respond to the version shown. A placeholder has no version to give.
  const ref = thread.item?.key ?? thread.missing!.ref;
  const shown = thread.item === undefined ? undefined : versionOf(thread.item);
  // A stand-in and the reply found in its place have one key, so this stays while one becomes the other.
  const [looked, setLooked] = useState<string>();
  const spot = useRef<HTMLDivElement>(null);
  const isItem = thread.item !== undefined;
  useLayoutEffect(() => {
    // The button is gone once the reply is in its place, whichever comes first. The focus stays here, in the thread.
    if (looked !== undefined && isItem) moveFocus(null, spot.current);
  }, [looked, isItem]);
  return (
    <li data-testid="thread" hidden={props.hidden}>
      <div ref={spot} tabIndex={-1} className="spot">
        {thread.item !== undefined ? (
          <Own
            item={thread.item}
            what={thread.motion !== undefined ? "motion" : depth === 0 ? "post" : "reply"}
            actions={actions}
          >
            <Item
              item={thread.item}
              toVersion={thread.toVersion}
              parentVersion={parentVersion}
              motion={thread.motion}
              beside={depth === 0 ? <CheckGhosts post={thread.item} ghosts={hasGhosts(thread)} /> : undefined}
            />
          </Own>
        ) : thread.motion !== undefined ? (
          <GoneMotion missing={thread.missing!} motion={thread.motion} />
        ) : thread.missing!.ghost !== undefined ? (
          <StandIn missing={thread.missing!} onResult={setLooked} />
        ) : (
          <Missing missing={thread.missing!} />
        )}
        {(thread.missing?.ghost !== undefined || looked !== undefined) && <Notice>{looked}</Notice>}
      </div>
      <TrustmarkLines marks={thread.trustmarks} />
      <Respond reactions={thread.reactions} refKey={ref} isPrivate={thread.item?.private} actions={actions}>
        {/* A ghost's file is in no copy here, and a vote has an answer of its own. */}
        {thread.item !== undefined && !thread.item.mine && !thread.item.ghost && thread.motion === undefined && (
          <Trustmark item={thread.item} what={depth === 0 ? "post" : "reply"} marks={thread.trustmarks} />
        )}
      </Respond>
      {thread.item !== undefined && <Acknowledgements item={thread.item} acknowledgements={thread.acknowledgements} />}
      {thread.replies.length > 0 && (
        <ul className={depth < MAX_INDENT ? "replies" : "replies flat"}>
          {thread.replies.map((r) => (
            <Thread
              key={threadKey(r)}
              thread={r}
              depth={depth + 1}
              actions={actions}
              {...(shown === undefined ? {} : { parentVersion: shown })}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/** Whether anything in a thread was found in a ghost's repository. */
function hasGhosts(thread: ThreadView): boolean {
  const next = [...thread.replies];
  for (let t = next.pop(); t !== undefined; t = next.pop()) {
    if (t.item?.ghost) return true;
    // Not `push(...)`: a stranger decides how many replies there are.
    for (const reply of t.replies) next.push(reply);
  }
  return false;
}

/** One item. Other people's text is shown as text or as Markdown, never as HTML. */
export function Item(props: {
  item: ItemView;
  toVersion?: number | undefined;
  parentVersion?: number | undefined;
  motion?: MotionView | undefined;
  /** What goes beside the title, or where a title would be: "Check for ghosts" on the post that starts a thread. */
  beside?: React.ReactNode;
}) {
  const { item, toVersion, parentVersion, motion, beside } = props;
  const readers = whoCanRead(item);
  const toEarlier = toVersion !== undefined && parentVersion !== undefined && toVersion < parentVersion;
  return (
    <div className={item.ghost ? "by-ghost" : undefined}>
      <div className="small">
        {item.ghost ? <GhostAuthor item={item} /> : <Author name={item.name} publicKey={item.author} />}
        <span className="muted">
          · {when(item.created)}
          {item.edited && " · edited"}
          {toVersion !== undefined && (toEarlier ? " · to an earlier version" : ` · to version ${toVersion}`)}
        </span>
      </div>
      {readers !== undefined && (
        <p className="private small">
          <strong>Private.</strong> {readers}
        </p>
      )}
      {(item.title !== undefined || beside !== undefined) && (
        <div className="beside-title">
          {item.title !== undefined && <h3>{item.title}</h3>}
          {beside}
        </div>
      )}
      {motion !== undefined ? (
        <Motion motion={motion} />
      ) : item.text !== undefined ? (
        item.type.split(";")[0]!.trim().toLowerCase() === "text/markdown" ? (
          // No author for a ghost: the server has none of their images, so each shows as what it is said to show.
          <Markdown
            text={item.text}
            files={item.files}
            tags={item.tags}
            {...(item.ghost ? {} : { author: item.author })}
          />
        ) : (
          <p className="text">{item.text}</p>
        )
      ) : (
        <p className="muted small">This item is {item.type}, which the app cannot show.</p>
      )}
    </div>
  );
}

/** A vote whose motion was removed: its question is the one that its results keep, with proof. */
function GoneMotion({ missing, motion }: { missing: MissingView; motion: MotionView }) {
  return (
    <div>
      <p className="missing small muted">
        A vote by <Author name={missing.name} publicKey={missing.author} />, who removed it.
      </p>
      <h3>{motion.title}</h3>
      <Motion motion={motion} />
    </div>
  );
}

/** Where content that something here responds to would be. */
function Missing({ missing }: { missing: MissingView }) {
  return (
    <p className="missing small muted">
      Something by <Author name={missing.name} publicKey={missing.author} /> that is not here. It may be removed, not
      fetched yet, or from someone you have no connection to.
    </p>
  );
}

function Author({ name, publicKey }: { name: string | undefined; publicKey: string }) {
  return name !== undefined ? <strong>{name}</strong> : <PublicKey id={publicKey} />;
}
