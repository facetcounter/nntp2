import { useId, useRef } from "react";
import { MAX_IMAGES, sizeText } from "../../src/image.ts";
import { moveFocus } from "./focus.ts";
import { AddImage, Chosen } from "./Images.tsx";
import { LinkFinder, LinkHint } from "./LinkFinder.tsx";
import { ChooseReaders, PrivateReaders } from "./Readers.tsx";
import { useAtOnce, useStatus } from "./queries.ts";
import { type Draft, useCompose } from "./useCompose.ts";
import { useLinkFinder } from "./useLinkFinder.ts";
import { PAGES } from "./usePage.ts";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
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

/** Beside the images of a private post or event: a large one is not kept as it was chosen. */
export function PrivateImages({ what = "post" }: { what?: "post" | "event" }) {
  const { data: status } = useStatus();
  if (status === undefined) return null;
  return (
    <Hint>
      In a private {what}, an image over {sizeText(status.privateImageBytes)} is made smaller, and loses detail,
      transparency and any animation. You can change the size under <a href={PAGES.preferences}>Settings</a>.
    </Hint>
  );
}

/** The box that writes a post, which can start as `draft`. `onPosted` is called once it is saved. */
export function Compose({ onPosted, draft }: { onPosted: () => void; draft?: Draft }) {
  const { title, setTitle, text, setText, images, readers, ...post } = useCompose(() => {
    // There is nothing to send any more, so the button that had the focus is disabled.
    moveFocus(button.current, heading.current);
    onPosted();
  }, draft);
  const heading = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const finder = useLinkFinder({ box, text, setText, offered: !readers.isPrivate });
  const hint = useId();
  return (
    <Section label="New post" heading={heading}>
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
          ref={box}
          aria-label="Post"
          aria-describedby={finder.offered ? hint : undefined}
          value={text}
          onChange={finder.typed}
          readOnly={post.saving}
          rows={draft === undefined ? 2 : 12}
          placeholder="Write a post. Markdown works, and #tags."
        />
        <LinkHint finder={finder} id={hint} />
        {images.map((image) => (
          <Chosen
            key={image.id}
            image={image}
            saving={post.saving}
            onChange={post.changeImage}
            onRemove={() => post.dropImage(image.id)}
          />
        ))}
        {readers.isPrivate && images.length > 0 && <PrivateImages />}
        <ErrorText error={post.error} />
        <Actions>
          <Button ref={button} type="submit" busy={post.saving} waiting="Saving…" disabled={!post.canSend}>
            Post
          </Button>
          <ChooseReaders readers={readers} disabled={post.saving} />
          {images.length < MAX_IMAGES && <AddImage onAdd={post.addImage} disabled={post.saving} />}
          <LinkFinder finder={finder} disabled={post.saving} />
          <WhatItDoes />
        </Actions>
        {/* Under the line, so that choosing "Private" does not move it from under the pointer. */}
        <PrivateReaders readers={readers} disabled={post.saving} />
      </form>
    </Section>
  );
}
