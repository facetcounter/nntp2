import { MAX_IMAGES } from "../../src/image.ts";
import { AddImage, Chosen } from "./Images.tsx";
import { ChooseReaders } from "./Readers.tsx";
import { useAtOnce } from "./queries.ts";
import { type Draft, useCompose } from "./useCompose.ts";
import { ErrorText } from "./ui/ErrorText.tsx";

/** The box that writes a post, which can start as `draft`. `onPosted` is called once it is saved. */
export function Compose({ onPosted, draft }: { onPosted: () => void; draft?: Draft }) {
  const { title, setTitle, text, setText, images, readers, ...post } = useCompose(onPosted, draft);
  const atOnce = useAtOnce();
  return (
    <form
      className="card compose"
      data-testid="compose"
      aria-busy={post.saving}
      onSubmit={(e) => {
        e.preventDefault();
        post.send();
      }}
    >
      <input
        aria-label="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        readOnly={post.saving}
        placeholder="Title (optional)"
      />
      <textarea
        aria-label="Post"
        value={text}
        onChange={(e) => setText(e.target.value)}
        readOnly={post.saving}
        rows={draft === undefined ? 3 : 12}
        placeholder="Write a post. Markdown works, and #tags."
      />
      {images.map((image) => (
        <Chosen
          key={image.id}
          image={image}
          saving={post.saving}
          onChange={post.changeImage}
          onRemove={() => post.dropImage(image.id)}
        />
      ))}
      <ChooseReaders readers={readers} disabled={post.saving} />
      <div role="status">
        {post.privateImages && (
          <p className="warning small">A private post cannot have images yet. Remove them, or make it public.</p>
        )}
      </div>
      <ErrorText error={post.error} />
      <div className="row">
        <button type="submit" disabled={!post.canSend}>
          {post.saving ? "Saving…" : "Post"}
        </button>
        {images.length < MAX_IMAGES && !readers.isPrivate && <AddImage onAdd={post.addImage} disabled={post.saving} />}
        <span className="muted small">
          {atOnce
            ? "Signed, saved and published at once."
            : 'Signed and saved. Nothing is published until you press "Publish".'}
        </span>
      </div>
    </form>
  );
}
