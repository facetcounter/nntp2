import { useState } from "react";
import { type OfferKind, offerTitleProblem } from "../../src/offers.ts";
import type { ChosenImage } from "./chosenImage.ts";
import { useFeedBusy, usePostOffer as useSave } from "./queries.ts";

/** The end of a day from a `date` box, in the page's time zone, in UTC to the second. Undefined with none chosen. */
export function endOf(date: string): string | undefined {
  const at = new Date(`${date}T23:59:59`);
  return date === "" || Number.isNaN(at.getTime()) ? undefined : at.toISOString().replace(/\.\d+Z$/, "Z");
}

/** The offer being written, and sending it. `onPosted` is called once it is saved. */
export function usePostOffer(onPosted: () => void) {
  const [kind, setKind] = useState<OfferKind>("give");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [lastDay, setLastDay] = useState("");
  // Images stay in the page until the offer is saved, as those of a post do.
  const [images, setImages] = useState<readonly ChosenImage[]>([]);
  // What is missing is said only once the user tried to send it without.
  const [tried, setTried] = useState(false);
  const save = useSave();
  const busy = useFeedBusy();
  const until = endOf(lastDay);
  const titleProblem = offerTitleProblem(title);
  const isPast = () => until !== undefined && Date.parse(until) <= Date.now();
  const [past, setPast] = useState(false);
  const empty = title.trim() === "" && text.trim() === "" && lastDay === "" && images.length === 0;
  return {
    kind,
    setKind,
    title,
    setTitle,
    /** What is wrong with the title: that it is too long at once, and that there is none after a try. */
    titleProblem:
      titleProblem !== undefined && (tried || title.trim() !== "")
        ? `${titleProblem[0]!.toUpperCase()}${titleProblem.slice(1)}.`
        : undefined,
    text,
    setText,
    lastDay,
    setLastDay: (date: string) => {
      setLastDay(date);
      setPast(false);
    },
    lastDayProblem: past ? "The last day is over already. Choose today or a later day." : undefined,
    images,
    addImage: (image: ChosenImage) => setImages((all) => [...all, image]),
    /** Puts `next` in the place of the image with its id. */
    changeImage: (next: ChosenImage) => setImages((all) => all.map((i) => (i.id === next.id ? next : i))),
    dropImage: (id: number) => setImages((all) => all.filter((i) => i.id !== id)),
    error: save.error,
    /** Whether the offer is being saved. Nothing can be typed or chosen then, or it would be lost. */
    saving: save.isPending,
    /** Whether there is something to send. What is missing in it is said when it is sent. */
    canSend: !busy && !empty && images.every((i) => i.problem === undefined),
    send: () => {
      setTried(true);
      setPast(isPast());
      if (titleProblem !== undefined || isPast()) return;
      save.mutate(
        { kind, title: title.trim(), text, images, ...(until === undefined ? {} : { until }) },
        {
          onSuccess: () => {
            setTitle("");
            setText("");
            setLastDay("");
            setTried(false);
            // One whose file was still being read when the offer was sent is not in it.
            setImages((all) => all.filter((i) => !images.includes(i)));
            onPosted();
          },
        },
      );
    },
  };
}
