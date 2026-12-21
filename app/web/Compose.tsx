import { MAX_IMAGES } from "../../src/image.ts";
import { AddImage, Chosen } from "./Images.tsx";
import { ChooseReaders, PrivateReaders } from "./Readers.tsx";
import { useAtOnce } from "./queries.ts";
import { type Draft, useCompose } from "./useCompose.ts";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Section } from "./ui/Section.tsx";

/** What pressing the button that saves does, which depends on whether what is written is published at once. */
export function WhatItDoes() {
  const atOnce = useAtOnce();
  return (
    <Hint>
      {atOnce
        ? "Signed, saved and published at once."
        : 'Signed and saved. Nothing is published until you press "Publish".'}
    </Hint>
  );
}

/** The box that writes a post, which can start as `draft`. `onPosted` is called once it is saved. */
export function Compose({ onPosted, draft }: { onPosted: () => void; draft?: Draft }) {
  const { title, setTitle, text, setText, images, readers, ...post } = useCompose(onPosted, draft);
  return (
    <Section label="New post">
      <form
        className="compose"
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
          rows={draft === undefined ? 2 : 12}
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
        <Notice kind="waits">
          {post.privateImages && "A private post cannot have images yet. Remove them, or make it public."}
        </Notice>
        <ErrorText error={post.error} />
        <Actions>
          <Button type="submit" disabled={!post.canSend}>
            {post.saving ? "Saving…" : "Post"}
          </Button>
          <ChooseReaders readers={readers} disabled={post.saving} />
          {images.length < MAX_IMAGES && !readers.isPrivate && (
            <AddImage onAdd={post.addImage} disabled={post.saving} />
          )}
          <WhatItDoes />
        </Actions>
        {/* Under the line, so that choosing "Private" does not move it from under the pointer. */}
        <PrivateReaders readers={readers} disabled={post.saving} />
      </form>
    </Section>
  );
}
