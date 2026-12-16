import { whoCanRead } from "../../src/privacy.ts";
import type { ItemView, MissingView, ThreadView } from "../types.ts";
import { CheckGhosts } from "./CheckGhosts.tsx";
import { PublicKey, when } from "./common.tsx";
import { GhostAuthor, GhostMark } from "./Ghost.tsx";
import { everyVersion, versionOf } from "./itemKey.ts";
import { Markdown } from "./Markdown.ts";
import { Own } from "./Own.tsx";
import { Respond } from "./Respond.tsx";
import type { FeedActions } from "./useFeedActions.ts";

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
  return (
    <li data-testid="thread" hidden={props.hidden}>
      {thread.item !== undefined ? (
        <Own item={thread.item} what={depth === 0 ? "post" : "reply"} actions={actions}>
          <Item item={thread.item} toVersion={thread.toVersion} parentVersion={parentVersion} />
        </Own>
      ) : (
        <Missing missing={thread.missing!} />
      )}
      <Respond reactions={thread.reactions} refKey={ref} isPrivate={thread.item?.private} actions={actions} />
      {thread.item !== undefined && depth === 0 && <CheckGhosts post={thread.item} />}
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

/** One item. Other people's text is shown as text or as Markdown, never as HTML. */
export function Item(props: { item: ItemView; toVersion?: number | undefined; parentVersion?: number | undefined }) {
  const { item, toVersion, parentVersion } = props;
  const readers = whoCanRead(item);
  const toEarlier = toVersion !== undefined && parentVersion !== undefined && toVersion < parentVersion;
  return (
    <div className={item.ghost ? "by-ghost" : undefined}>
      <div className="small">
        {item.ghost ? <GhostAuthor item={item} /> : <Author name={item.name} publicKey={item.author} />}
        {!item.ghost && !item.mine && <GhostMark publicKey={item.author} name={item.name} />}{" "}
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
      {item.title !== undefined && <h3>{item.title}</h3>}
      {item.text !== undefined ? (
        item.type.split(";")[0]!.trim().toLowerCase() === "text/markdown" ? (
          // No author for a ghost: the server has none of their images, so each shows as what it is said to show.
          <Markdown text={item.text} files={item.files} {...(item.ghost ? {} : { author: item.author })} />
        ) : (
          <p className="text">{item.text}</p>
        )
      ) : (
        <p className="muted small">This item is {item.type}, which the app cannot show.</p>
      )}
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
