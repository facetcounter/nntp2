import { useLayoutEffect, useState } from "react";
import { whoCanRead } from "../../src/privacy.ts";
import type { ItemView, MissingView, MotionView, ThreadView } from "../types.ts";
import { Acknowledgements } from "./Acknowledgements.tsx";
import { Author } from "./Author.tsx";
import { CheckGhosts } from "./CheckGhosts.tsx";
import { moveFocus } from "./focus.ts";
import { GhostAuthor } from "./Ghost.tsx";
import { everyVersion, versionOf } from "./itemKey.ts";
import { Markdown } from "./Markdown.ts";
import { Motion } from "./Motion.tsx";
import { EditOwn, OwnControls } from "./Own.tsx";
import { Respond } from "./Respond.tsx";
import { StandIn } from "./StandIn.tsx";
import { Trustmark, TrustmarkLines } from "./Trustmarks.tsx";
import type { FeedActions } from "./useFeedActions.ts";
import { useOpened } from "./useOpened.ts";
import { useOwn } from "./useOwn.ts";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Time } from "./ui/Time.tsx";

/** Replies indent under their parent up to this depth, and no further. */
const MAX_INDENT = 4;

/** The same for every version of an item, so that an edit does not take the thread out and put in another. */
export function threadKey(t: ThreadView): string {
  return t.item === undefined ? t.missing!.ref : everyVersion(t.item);
}

/**
 * One item or placeholder, the one line of what can be done with it, and its
 * replies under it.
 * `parentVersion` is the version shown of the item this replies to.
 */
export function Thread(props: {
  thread: ThreadView;
  depth: number;
  actions: FeedActions;
  parentVersion?: number;
  hidden?: boolean;
  /** On the page of a ghost, whose copy is what shows: there is nothing to check or to hide. */
  onGhostPage?: boolean;
}) {
  const { thread, depth, actions, parentVersion } = props;
  // Respond to the version shown. A placeholder has no version to give.
  const ref = thread.item?.key ?? thread.missing!.ref;
  const shown = thread.item === undefined ? undefined : versionOf(thread.item);
  // A stand-in and the reply found in its place have one key, so this stays while one becomes the other.
  const [looked, setLooked] = useState<string>();
  // Whether a link or a search led to this item.
  const { opened, spot } = useOpened<HTMLDivElement>(thread.item?.key);
  const isItem = thread.item !== undefined;
  // "Hide ghosts" puts the stand-in back, and what was said of the reply is not so any more.
  const [wasItem, setWasItem] = useState(isItem);
  if (wasItem !== isItem) {
    setWasItem(isItem);
    if (!isItem) setLooked(undefined);
  }
  const what = thread.motion !== undefined ? "motion" : depth === 0 ? "post" : "reply";
  // Here and not beside the item, so that editing it leaves a reply that is being written under it.
  const own = useOwn(thread.item, what === "post", actions);
  useLayoutEffect(() => {
    // The button is gone once the reply is in its place, whichever comes first. The focus stays here, in the thread.
    if (looked !== undefined && isItem) moveFocus(null, spot.current);
  }, [looked, isItem, spot]);
  return (
    <li data-testid="thread" hidden={props.hidden}>
      <div ref={spot} tabIndex={-1} aria-current={opened ? "true" : undefined}>
        {thread.item !== undefined ? (
          own.mode === "edit" ? (
            <EditOwn item={thread.item} what={what} own={own} />
          ) : (
            <Item
              item={thread.item}
              toVersion={thread.toVersion}
              parentVersion={parentVersion}
              motion={thread.motion}
            />
          )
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
      <Respond
        reactions={thread.reactions}
        refKey={ref}
        isPrivate={thread.item?.private}
        actions={actions}
        // What the page of a ghost shows of theirs is in no copy that an answer goes by.
        closed={thread.item === undefined || (props.onGhostPage === true && thread.item.ghost === true)}
      >
        {thread.item?.mine && own.mode !== "edit" && (
          <OwnControls item={thread.item} what={what} own={own} actions={actions} />
        )}
        {/* A ghost's file is in no copy here, and a vote has an answer of its own. */}
        {thread.item !== undefined && !thread.item.mine && !thread.item.ghost && thread.motion === undefined && (
          <Trustmark item={thread.item} what={depth === 0 ? "post" : "reply"} marks={thread.trustmarks} />
        )}
        {depth === 0 && !props.onGhostPage && (
          <CheckGhosts top={thread.item ?? thread.missing!} ghosts={hasGhosts(thread)} />
        )}
        {thread.item !== undefined && (
          <Acknowledgements item={thread.item} acknowledgements={thread.acknowledgements} />
        )}
      </Respond>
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
  /** What it is: under the title, or before who wrote it when there is none. */
  lead?: React.ReactNode;
}) {
  const { item, toVersion, parentVersion, motion, lead } = props;
  const readers = whoCanRead(item);
  const toEarlier = toVersion !== undefined && parentVersion !== undefined && toVersion < parentVersion;
  const byline = (
    <>
      {item.ghost ? <GhostAuthor item={item} /> : <Author name={item.name} publicKey={item.author} />} ·{" "}
      <Time at={item.created} />
      {item.edited && " · edited"}
      {toVersion !== undefined && (toEarlier ? " · to an earlier version" : ` · to version ${toVersion}`)}
    </>
  );
  const privacy = readers !== undefined && (
    <>
      <strong>Private.</strong> {readers}
    </>
  );
  return (
    <div className={item.ghost ? "item by-ghost" : "item"}>
      {item.title === undefined ? (
        <Meta>
          {lead}
          {lead !== undefined && " · "}
          {byline}
          {privacy && " · "}
          {privacy}
        </Meta>
      ) : (
        <>
          <div className="title-line">
            <h3>{item.title}</h3>
            <Meta>{byline}</Meta>
          </div>
          {(lead !== undefined || privacy) && (
            <Meta>
              {lead}
              {lead !== undefined && privacy && " · "}
              {privacy}
            </Meta>
          )}
        </>
      )}
      {motion !== undefined ? (
        <Motion motion={motion} />
      ) : item.text !== undefined ? (
        item.type.split(";")[0]!.trim().toLowerCase() === "text/markdown" ? (
          // No author for a ghost: the server has none of their images, so each shows as what it is said to show.
          <Markdown
            text={item.text}
            files={item.files}
            version={item.key.slice(item.author.length + 1)}
            tags={item.tags}
            {...(item.links === undefined ? {} : { links: item.links })}
            {...(item.ghost ? {} : { author: item.author })}
          />
        ) : (
          <p className="text">{item.text}</p>
        )
      ) : (
        <Meta>This item is {item.type}, which the app cannot show.</Meta>
      )}
    </div>
  );
}

/** A vote whose motion was removed: its question is the one that its results keep, with proof. */
function GoneMotion({ missing, motion }: { missing: MissingView; motion: MotionView }) {
  return (
    <div className="item">
      <Meta>
        A vote by <Author name={missing.name} publicKey={missing.author} />, who removed it.
      </Meta>
      <h3>{motion.title}</h3>
      <Motion motion={motion} />
    </div>
  );
}

/** Where content that something here responds to would be. */
function Missing({ missing }: { missing: MissingView }) {
  return (
    <Meta>
      Something by <Author name={missing.name} publicKey={missing.author} /> that is not here. It may be removed, not
      fetched yet, or from someone you have no connection to. It cannot be answered while it is not here.
    </Meta>
  );
}
