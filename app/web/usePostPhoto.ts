import { useState } from "react";
import { imageKind } from "../../src/image.ts";
import { captionLength, captionProblem, MAX_CAPTION } from "../../src/photos.ts";
import { openPicture, type Picture } from "./photoDraw.ts";
import type { Look } from "./photoEffects.ts";
import { useFeedBusy, usePostPhoto as useSave } from "./queries.ts";
import { usePhotoFrame } from "./usePhotoFrame.ts";

/** A picture that was chosen. It stays in the page, and only the square made from it is posted. */
interface Chosen {
  readonly picture: Picture;
  /** Whether the file is of a kind that can move, of which only the first picture is kept. */
  readonly moves: boolean;
}

/** The photo being made: its picture, the square of it, its look and its words, and posting it. */
export function usePostPhoto() {
  const [chosen, setChosen] = useState<Chosen>();
  const [unreadable, setUnreadable] = useState(false);
  const [look, setLook] = useState<Look>("none");
  const [alt, setAlt] = useState("");
  const [caption, setCaption] = useState("");
  const frame = usePhotoFrame(chosen?.picture);
  const save = useSave();
  const busy = useFeedBusy();
  const problem = captionProblem(caption);
  return {
    picture: chosen?.picture,
    /** Whether to say that only the first picture of one that moves is kept. */
    moves: chosen?.moves === true,
    /** Whether the file that was chosen is no picture this browser can show. */
    unreadable,
    frame,
    look,
    setLook,
    alt,
    setAlt,
    caption,
    setCaption,
    /** How many characters the caption may still get. Under 0 it is too long. */
    left: MAX_CAPTION - captionLength(caption.trim()),
    /** What is wrong with the caption, if anything. */
    problem,
    /** Takes a file as the picture, in place of any that was chosen before. The words stay. */
    choose: async (file: Blob) => {
      try {
        const kind = imageKind(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
        const picture = await openPicture(file);
        setChosen({ picture, moves: kind === "gif" });
        setUnreadable(false);
        setLook("none");
        frame.reset();
      } catch {
        setUnreadable(true);
      }
    },
    /** Leaves the photo and its words, as if none had been chosen. */
    discard: () => {
      setChosen(undefined);
      setUnreadable(false);
      setLook("none");
      setAlt("");
      setCaption("");
      frame.reset();
    },
    error: save.error,
    /** Whether the photo is being saved. Nothing can be typed or chosen then, or it would be lost. */
    saving: save.isPending,
    canSend: chosen !== undefined && !busy && problem === undefined,
    send: () => {
      if (chosen === undefined) return;
      save.mutate(
        { picture: chosen.picture, crop: frame.crop, look, alt, caption },
        {
          onSuccess: () => {
            setChosen(undefined);
            setLook("none");
            setAlt("");
            setCaption("");
            frame.reset();
          },
        },
      );
    },
  };
}
