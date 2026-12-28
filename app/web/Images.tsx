/** Choosing images for a post. They stay in the page until the post is sent. */
import { useEffect, useRef, useState } from "react";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, sizeText } from "../../src/image.ts";
import { choose, type ChosenImage } from "./chosenImage.ts";
import { thenToTop, usePanelFocus } from "./focus.ts";
import { useMakeSmaller } from "./useMakeSmaller.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Status } from "./ui/Status.tsx";

/** A button that asks for an image file, and says so when that cannot be read. It goes in an `Actions`. */
export function AddImage({ onAdd, disabled = false }: { onAdd: (image: ChosenImage) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<Error | null>(null);
  return (
    <>
      <Act disabled={disabled} onClick={() => input.current?.click()}>
        Add image
      </Act>
      <input
        ref={input}
        type="file"
        hidden
        accept={Object.values(IMAGE_TYPES).join(",")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // So that choosing the same file again is a change.
          const clear = e.target;
          if (file === undefined) return;
          setError(null);
          void choose(file)
            .then(onAdd, () => setError(new Error("That file could not be read.")))
            .finally(() => (clear.value = ""));
        }}
      />
      <ErrorText error={error} />
    </>
  );
}

/** Shows a file that is only in the page, through an address that lasts as long as this does. */
function Preview({ file }: { file: Blob }) {
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    img.current!.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img ref={img} alt="" />;
}

/** One chosen image, with a box for its description. Nothing in it can be changed while `saving`. */
export function Chosen(props: {
  image: ChosenImage;
  saving?: boolean;
  onChange: (image: ChosenImage) => void;
  onRemove: () => void;
}) {
  const { image, saving = false, onChange, onRemove } = props;
  const { failed, makeSmaller } = useMakeSmaller(image, onChange);
  // "Make it smaller" goes once that is done, and "Remove image" stays.
  const { opener: remove } = usePanelFocus(image.problem === "too large");
  return (
    <div className="chosen" data-testid="chosen-image">
      {image.problem !== "not an image" && <Preview file={image.file} />}
      <div>
        <input
          aria-label="Description of the image"
          value={image.alt}
          readOnly={saving}
          onChange={(e) => onChange({ ...image, alt: e.target.value })}
          placeholder="Describe the image, for someone who cannot see it"
        />
        {image.problem === "not an image" && <Status kind="failed">That is not a JPEG, PNG, GIF or WebP image.</Status>}
        {image.problem === "too large" && (
          <Status kind="waits">
            This image is {sizeText(image.file.size)}, and the most is {sizeText(MAX_IMAGE_BYTES)}. Made smaller, it
            loses detail, transparency and any animation.
          </Status>
        )}
        <ErrorText error={failed ? new Error("This browser could not make it smaller.") : null} />
        <Actions>
          {image.problem === "too large" && <Act onClick={makeSmaller}>Make it smaller</Act>}
          <Act ref={remove} disabled={saving} onClick={thenToTop(onRemove)}>
            Remove image
          </Act>
        </Actions>
      </div>
    </div>
  );
}
