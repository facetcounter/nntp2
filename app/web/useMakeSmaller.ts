import { useState } from "react";
import { type ChosenImage, shrink } from "./chosenImage.ts";
import { useLatest } from "./useLatest.ts";

/** Makes a chosen image small enough to post, and gives `onChange` the new one. Its description stays, also what is typed meanwhile. */
export function useMakeSmaller(image: ChosenImage, onChange: (image: ChosenImage) => void) {
  const [failed, setFailed] = useState(false);
  const latest = useLatest(image);
  const makeSmaller = () =>
    void shrink(image.file).then(
      (file) => onChange({ id: image.id, file, alt: latest.current.alt }),
      () => setFailed(true),
    );
  return { failed, makeSmaller };
}
