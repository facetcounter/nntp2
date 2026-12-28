import { useEffect, useRef, useState } from "react";
import { IMAGE_TYPES } from "../../src/image.ts";
import { WhatItDoes } from "./Compose.tsx";
import { usePanelFocus } from "./focus.ts";
import { Looks, PhotoFrame } from "./PhotoFrame.tsx";
import { usePostPhoto } from "./usePostPhoto.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";

/** The box that posts a photo: the picture under its square, the looks, and its words. */
export function PostPhoto() {
  const photo = usePostPhoto();
  const { picture, frame } = photo;
  // "Post" and "Cancel" go with the picture, and the button that chooses one stays.
  const { opener: chooser } = usePanelFocus(picture !== undefined);
  const input = useRef<HTMLInputElement>(null);
  /** Whether "Provide alt text" was pressed. */
  const [describing, setDescribing] = useState(false);
  const altBox = useRef<HTMLInputElement>(null);
  // The press that opened the box took its own button away, so the focus goes to the box.
  useEffect(() => {
    if (describing) altBox.current?.focus();
  }, [describing]);
  return (
    <Section label="New photo">
      <form
        className="compose"
        data-testid="post-photo"
        aria-busy={photo.saving}
        onSubmit={(e) => {
          e.preventDefault();
          photo.send();
        }}
      >
        {picture !== undefined && (
          <>
            <PhotoFrame picture={picture} look={photo.look} frame={frame} disabled={photo.saving} />
            <Looks
              picture={picture}
              crop={frame.crop}
              look={photo.look}
              onChoose={photo.setLook}
              disabled={photo.saving}
            />
            {photo.moves && <Hint>Of a GIF that moves, only the first picture is kept.</Hint>}
            <Field
              label="Caption"
              hint={photo.left >= 0 ? `${photo.left} characters left. #tags work.` : undefined}
              error={photo.problem && `${sentence(photo.problem)}.`}
            >
              {(control) => (
                <textarea
                  {...control}
                  value={photo.caption}
                  onChange={(e) => photo.setCaption(e.target.value)}
                  readOnly={photo.saving}
                  rows={2}
                />
              )}
            </Field>
            {/* The caption is the alt text unless another is given, so the box is there only when asked for. */}
            {describing || photo.alt !== "" ? (
              <Field label="Alt text" hint="For someone who cannot see the photo. Without one, the caption is used.">
                {(control) => (
                  <input
                    {...control}
                    ref={altBox}
                    value={photo.alt}
                    onChange={(e) => photo.setAlt(e.target.value)}
                    readOnly={photo.saving}
                  />
                )}
              </Field>
            ) : (
              <Actions>
                <Act onClick={() => setDescribing(true)}>Provide alt text</Act>
                <Hint>Without one, the caption is used.</Hint>
              </Actions>
            )}
          </>
        )}
        {photo.unreadable && <Status kind="failed">That is not a JPEG, PNG, GIF or WebP image.</Status>}
        <ErrorText error={photo.error} />
        <Actions>
          {picture !== undefined && (
            <Button type="submit" busy={photo.saving} waiting="Saving…" disabled={!photo.canSend}>
              Post
            </Button>
          )}
          <Act ref={chooser} disabled={photo.saving} onClick={() => input.current?.click()}>
            {picture === undefined ? "Choose a photo" : "Choose another photo"}
          </Act>
          {picture !== undefined && (
            <Act
              disabled={photo.saving}
              onClick={() => {
                photo.discard();
                setDescribing(false);
              }}
            >
              Cancel
            </Act>
          )}
          {picture !== undefined && <WhatItDoes />}
        </Actions>
        <input
          ref={input}
          type="file"
          hidden
          aria-label="The file of the photo"
          accept={Object.values(IMAGE_TYPES).join(",")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            // So that choosing the same file again is a change.
            const clear = e.target;
            if (file) void photo.choose(file).finally(() => (clear.value = ""));
          }}
        />
      </form>
    </Section>
  );
}

/** A message from the format code, which starts small, as a sentence. */
const sentence = (message: string): string => message.charAt(0).toUpperCase() + message.slice(1);
