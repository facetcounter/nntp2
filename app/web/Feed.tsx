import { useEffect, useState } from "react";
import type { Feed as FeedData, ItemView } from "../types.ts";
import { api } from "./api.ts";
import { PublicKey, when } from "./common.tsx";
import { useAction } from "./useAction.ts";

/**
 * The box that writes a post, and the posts from your tree and your
 * X
 * the feed reads the trees again. `onPosted` is called after a post is
 * saved, so the publish bar can catch up.
 */
export function Feed({ revision, onPosted }: { revision: string; onPosted: () => void }) {
  const [feed, setFeed] = useState<FeedData>();
  const { busy, error, run } = useAction();
  useEffect(() => {
    void run(api.feed).then((f) => f && setFeed(f));
  }, [run, revision]);

  return (
    <section className="card">
      <h2>Feed</h2>
      {error && <p className="error">{error}</p>}
      <Compose
        busy={busy}
        onPost={(request) =>
          run(() => api.post(request)).then((f) => {
            if (!f) return false;
            setFeed(f);
            onPosted();
            return true;
          })
        }
      />
      {feed === undefined ? null : feed.posts.length === 0 ? (
        <p className="muted">No posts yet.</p>
      ) : (
        <ul className="posts">
          {feed.posts.map((p) => (
            <Post key={p.key} post={p} />
          ))}
        </ul>
      )}
    </section>
  );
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

/** One post. Other people's text is shown only as text, never as HTML. */
function Post({ post }: { post: ItemView }) {
  return (
    <li>
      <div className="small">
        {post.name !== undefined ? <strong>{post.name}</strong> : <PublicKey id={post.author} />}{" "}
        <span className="muted">
          · {when(post.created)}
          {post.edited && " · edited"}
        </span>
      </div>
      {post.title !== undefined && <h3>{post.title}</h3>}
      {post.text !== undefined ? (
        <p className="text">{post.text}</p>
      ) : (
        <p className="muted small">This post is {post.type}, which the app cannot show.</p>
      )}
    </li>
  );
}
