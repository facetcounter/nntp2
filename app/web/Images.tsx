/** Choosing images for a post. They stay in the page until the post is sent. */
import { useEffect, useRef } from "react";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, sizeText } from "../../src/image.ts";
import { choose, type ChosenImage } from "./chosenImage.ts";
import { useMakeSmaller } from "./useMakeSmaller.ts";

/** A button that asks for an image file. */
export function AddImage({ onAdd, disabled = false }: { onAdd: (image: ChosenImage) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="secondary" disabled={disabled} onClick={() => input.current?.click()}>
        Add image
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept={Object.values(IMAGE_TYPES).join(",")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // So that choosing the same file again is a change.
          const clear = e.target;
          if (file)
            void choose(file)
              .then(onAdd)
              .finally(() => (clear.value = ""));
        }}
      />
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
        {image.problem === "not an image" && (
          <p className="warning small">That is not a JPEG, PNG, GIF or WebP image.</p>
        )}
        {image.problem === "too large" && (
          <p className="warning small">
            This image is {sizeText(image.file.size)}, and the most is {sizeText(MAX_IMAGE_BYTES)}. Made smaller, it
            loses detail, transparency and any animation.
          </p>
        )}
        {failed && <p className="error">This browser could not make it smaller.</p>}
        <div className="row">
          {image.problem === "too large" && (
            <button type="button" className="small" onClick={makeSmaller}>
              Make it smaller
            </button>
          )}
          <button type="button" className="link small" disabled={saving} onClick={onRemove}>
            Remove image
          </button>
        </div>
      </div>
    </div>
  );
}
