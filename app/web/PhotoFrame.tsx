import { useEffect, useId, useRef } from "react";
import { type Crop, MAX_ZOOM } from "./photoCrop.ts";
import { drawFrame, drawLook, FRAME, type Picture, SQUARE } from "./photoDraw.ts";
import { type Look, LOOKS } from "./photoEffects.ts";
import type { usePhotoFrame } from "./usePhotoFrame.ts";
import { Choice, Choices } from "./ui/Choices.tsx";
import { Field } from "./ui/Field.tsx";

/**
 * The picture under a square that shows what will be kept, with what falls
 * outside it dimmed. It is dragged with a mouse, a finger or a pen, moved with
 * the arrow keys, and zoomed with the slider under it.
 */
export function PhotoFrame(props: {
  picture: Picture;
  look: Look;
  frame: ReturnType<typeof usePhotoFrame>;
  disabled?: boolean;
}) {
  const { picture, look, frame, disabled = false } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const hint = useId();
  // A canvas is outside React: it is drawn again whenever what it shows changes.
  useEffect(() => {
    if (canvas.current !== null) drawFrame(canvas.current, picture, frame.crop, look);
  }, [picture, frame.crop, look]);
  const percent = (part: number) => Math.round(part * 100);
  /** How wide the square is on the screen. */
  const square = (element: Element) => (element.clientWidth * SQUARE) / FRAME || SQUARE;
  return (
    <>
      <div
        className="photo-frame"
        // A slider, so that a screen reader says where the square is after each move. It has two directions, which the words give.
        role="slider"
        aria-label="Position the photo"
        aria-describedby={hint}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent(frame.crop.x)}
        aria-valuetext={`${percent(frame.crop.x)} percent across, ${percent(frame.crop.y)} percent down`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (!disabled && frame.press(e.key)) e.preventDefault();
        }}
        onPointerDown={(e) => {
          if (disabled) return;
          frame.grab(e.clientX, e.clientY);
          // So that the drag goes on when the pointer leaves the frame. Without it, it ends at the edge.
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // A pointer that is gone already cannot be kept.
          }
        }}
        onPointerMove={(e) => frame.drag(e.clientX, e.clientY, square(e.currentTarget))}
        onPointerUp={frame.drop}
        onPointerCancel={frame.drop}
      >
        <canvas ref={canvas} width={FRAME} height={FRAME} aria-hidden />
      </div>
      <div id={hint} className="ui-hint">
        Drag the picture, or press the arrow keys, to choose what the square keeps. The dimmed part is left out.
      </div>
      <Field label="Zoom">
        {(control) => (
          <input
            {...control}
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={frame.crop.zoom}
            disabled={disabled}
            onChange={(e) => frame.setZoom(Number(e.target.value))}
          />
        )}
      </Field>
    </>
  );
}

/** The pixels on a side of the small square that shows a look. */
const SMALL = 64;

/** The square that will be kept, small, with one look on it. */
function LookSquare({ picture, crop, look }: { picture: Picture; crop: Crop; look: Look }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current !== null) drawLook(canvas.current, picture, crop, look);
  }, [picture, crop, look]);
  return <canvas ref={canvas} width={SMALL} height={SMALL} aria-hidden />;
}

/** The looks to choose from, each shown on this picture. Choosing one changes nothing but what the frame shows. */
export function Looks(props: {
  picture: Picture;
  crop: Crop;
  look: Look;
  onChoose: (look: Look) => void;
  disabled?: boolean;
}) {
  const { picture, crop, look, onChoose, disabled = false } = props;
  return (
    <div className="photo-looks">
      <Choices legend="Look" one line>
        {LOOKS.map(({ id, name }) => (
          <Choice key={id} chosen={look === id} disabled={disabled} onChange={() => onChoose(id)}>
            <LookSquare picture={picture} crop={crop} look={id} />
            {name}
          </Choice>
        ))}
      </Choices>
    </div>
  );
}
