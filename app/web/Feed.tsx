import { useEffect, useState } from "react";
import type { Feed as FeedData, ItemView, MissingView, ReactionView, ThreadView } from "../types.ts";
import { api } from "./api.ts";
import { PublicKey, when } from "./common.tsx";
import { useAction } from "./useAction.ts";

/** The emoji offered to add. Any other emoji someone used shows too. */
const OFFERED = ["👍", "❤️", "😂", "🎉", "😮", "😢"];

/** Shown after a reaction is taken back. See "Published is permanent" in the content skill. */
const REMOVED = "Removed from your repository. If you had published it, copies may remain.";

/** Shown before an edit is saved. Matches `edited` in src/store.ts. */
const EDIT_NOTE = "Earlier versions stay in your repository, and anyone who fetched them may keep them.";

/** Replies indent under their parent up to this depth, and no further. */
const MAX_INDENT = 4;

/** What a thread can do to your content, each returning whether it worked. */
interface Actions {
  readonly busy: boolean;
  readonly reply: (ref: string, text: string) => Promise<boolean>;
  readonly react: (ref: string, emoji: string, remove: boolean) => Promise<boolean>;
  readonly edit: (ref: string, change: { title?: string; text: string }) => Promise<boolean>;
  readonly remove: (ref: string) => Promise<boolean>;
}

/**
 * The box that writes a post, and the threads from your tree and your
 * connections' trees. When `revision` changes, such as after a fetch, the
 * feed reads the trees again. `onSaved` is called after anything is saved,
 * so the publish bar can catch up.
 */
export function Feed({ revision, onSaved }: { revision: string; onSaved: () => void }) {
  const [feed, setFeed] = useState<FeedData>();
  const [notice, setNotice] = useState<string>();
  const { busy, error, run } = useAction();
  useEffect(() => {
    void run(api.feed).then((f) => f && setFeed(f));
  }, [run, revision]);

  /** Runs a change, shows the feed it returns, and tells the publish bar. */
  const save = (call: () => Promise<FeedData>, after?: string) =>
    run(call).then((f) => {
      setNotice(f && after);
      if (!f) return false;
      setFeed(f);
      onSaved();
      return true;
    });

  const actions: Actions = {
    busy,
    reply: (ref, text) => save(() => api.reply({ ref, text })),
    react: (ref, emoji, remove) =>
      remove ? save(() => api.unreact({ ref, emoji }), REMOVED) : save(() => api.react({ ref, emoji })),
    edit: (ref, change) => save(() => api.edit({ ref, ...change })),
    remove: (ref) => save(() => api.remove(ref), REMOVED),
  };

  return (
    <section className="card">
      <h2>Feed</h2>
      {error && <p className="error">{error}</p>}
      {notice && <p className="notice small">{notice}</p>}
      <Compose busy={busy} onPost={(request) => save(() => api.post(request))} />
      {feed === undefined ? null : feed.threads.length === 0 ? (
        <p className="muted">No posts yet.</p>
      ) : (
        <ul className="posts">
          {feed.threads.map((t) => (
            <Thread key={threadKey(t)} thread={t} depth={0} actions={actions} />
          ))}
        </ul>
      )}
    </section>
  );
}

function threadKey(t: ThreadView): string {
  return t.item?.key ?? t.missing!.ref;
}

/** The version in an item's key, `<public key>/<contentid>/<version>`. */
function versionOf(item: ItemView): number {
  return Number(item.key.slice(item.key.lastIndexOf("/") + 1));
}

function Compose(props: { busy: boolean; onPost: (r: { title?: string; text: string }) => Promise<boolean> }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  return (
    <form
      className="compose"
      onSubmit={(e) => {
        e.preventDefault();
        void props.onPost({ ...(title.trim() === "" ? {} : { title }), text }).then((ok) => {
          if (ok) {
            setTitle("");
            setText("");
          }
        });
      }}
    >
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" />
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Write a post" required />
      <div className="row">
        <button type="submit" disabled={props.busy || text.trim() === ""}>
          Post
        </button>
        <span className="muted small">Signed and saved. Nothing is published until you press "Publish".</span>
      </div>
    </form>
  );
}

/**
 * One item or placeholder, what it can do, and its replies under it.
 * `parentVersion` is the version shown of the item this replies to.
 */
function Thread(props: { thread: ThreadView; depth: number; actions: Actions; parentVersion?: number }) {
  const { thread, depth, actions, parentVersion } = props;
  // Respond to the version shown. A placeholder has no version to give.
  const ref = thread.item?.key ?? thread.missing!.ref;
  const shown = thread.item === undefined ? undefined : versionOf(thread.item);
  return (
    <li>
      {thread.item !== undefined ? (
        <Own item={thread.item} isPost={depth === 0} actions={actions}>
          <Item item={thread.item} toVersion={thread.toVersion} parentVersion={parentVersion} />
        </Own>
      ) : (
        <Missing missing={thread.missing!} />
      )}
      <Respond reactions={thread.reactions} refKey={ref} actions={actions} />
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

/** One item. Other people's text is shown only as text, never as HTML. */
function Item(props: { item: ItemView; toVersion: number | undefined; parentVersion: number | undefined }) {
  const { item, toVersion, parentVersion } = props;
  const toEarlier = toVersion !== undefined && parentVersion !== undefined && toVersion < parentVersion;
  return (
    <>
      <div className="small">
        <Author name={item.name} publicKey={item.author} />{" "}
        <span className="muted">
          · {when(item.created)}
          {item.edited && " · edited"}
          {toVersion !== undefined && (toEarlier ? " · to an earlier version" : ` · to version ${toVersion}`)}
        </span>
      </div>
      {item.title !== undefined && <h3>{item.title}</h3>}
      {item.text !== undefined ? (
        <p className="text">{item.text}</p>
      ) : (
        <p className="muted small">This item is {item.type}, which the app cannot show.</p>
      )}
    </>
  );
}

/**
 * An item, and for your own, "Edit" and "Remove". Editing replaces the item
 * with a box holding its text, and for a post its title, until it is saved.
 */
function Own(props: { item: ItemView; isPost: boolean; actions: Actions; children: React.ReactNode }) {
  const { item, isPost, actions } = props;
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  if (!item.mine) return <>{props.children}</>;
  if (mode === "edit") {
    return (
      <form
        className="compose"
        onSubmit={(e) => {
          e.preventDefault();
          void actions
            .edit(item.key, { ...(isPost ? { title } : {}), text })
            .then((ok) => ok && setMode("view"));
        }}
      >
        {isPost && <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" />}
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} required />
        <div className="row">
          <button type="submit" disabled={actions.busy || text.trim() === ""}>
            Save
          </button>
          <button type="button" className="secondary" onClick={() => setMode("view")}>
            Cancel
          </button>
          <span className="muted small">{EDIT_NOTE}</span>
        </div>
      </form>
    );
  }
  return (
    <>
      {props.children}
      {mode === "remove" ? (
        <div className="panel small">
          <p>Remove this from your repository, every version of it? If you had published it, copies may remain.</p>
          <div className="row">
            <button disabled={actions.busy} onClick={() => void actions.remove(item.key)}>
              Remove
            </button>
            <button className="secondary" onClick={() => setMode("view")}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="row own">
          {item.text !== undefined && (
            <button
              className="link small"
              onClick={() => {
                setTitle(item.title ?? "");
                setText(item.text ?? "");
                setMode("edit");
              }}
            >
              Edit
            </button>
          )}
          <button className="link small" onClick={() => setMode("remove")}>
            Remove
          </button>
        </div>
      )}
    </>
  );
}

/** Where content that something here responds to would be. */
function Missing({ missing }: { missing: MissingView }) {
  return (
    <p className="missing small muted">
      Something by <Author name={missing.name} publicKey={missing.author} /> that is not here. It may be removed,
      not fetched yet, or from someone you have no connection to.
    </p>
  );
}

function Author({ name, publicKey }: { name: string | undefined; publicKey: string }) {
  return name !== undefined ? <strong>{name}</strong> : <PublicKey id={publicKey} />;
}

/** The reactions on one item, the emoji to add, and the reply box. */
function Respond({ reactions, refKey, actions }: { reactions: readonly ReactionView[]; refKey: string; actions: Actions }) {
  const [picking, setPicking] = useState(false);
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  const used = new Set(reactions.map((r) => r.emoji));
  return (
    <div className="respond">
      <div className="row reactions">
        {reactions.map((r) => (
          <button
            key={r.emoji}
            className={r.mine ? "reaction mine" : "reaction"}
            title={r.names.length > 0 ? r.names.join(", ") : undefined}
            disabled={actions.busy}
            onClick={() => void actions.react(refKey, r.emoji, r.mine)}
          >
            {r.emoji} {r.count}
          </button>
        ))}
        <button className="reaction" disabled={actions.busy} onClick={() => setPicking(!picking)} title="Add a reaction">
          +
        </button>
        <button className="link small" onClick={() => setReplying(!replying)}>
          Reply
        </button>
      </div>
      {picking && (
        <div className="row reactions">
          {OFFERED.filter((e) => !used.has(e)).map((e) => (
            <button
              key={e}
              className="reaction"
              disabled={actions.busy}
              onClick={() => void actions.react(refKey, e, false).then((ok) => ok && setPicking(false))}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      {replying && (
        <form
          className="compose"
          onSubmit={(e) => {
            e.preventDefault();
            void actions.reply(refKey, text).then((ok) => {
              if (ok) {
                setText("");
                setReplying(false);
              }
            });
          }}
        >
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Write a reply" required />
          <div className="row">
            <button type="submit" disabled={actions.busy || text.trim() === ""}>
              Reply
            </button>
            <button type="button" className="secondary" onClick={() => setReplying(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
