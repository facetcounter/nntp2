import { useState } from "react";
import { eventTitleProblem } from "../../src/events.ts";
import type { ChosenImage } from "./chosenImage.ts";
import { unreadable, utcOf } from "./localTime.ts";
import { useFeedBusy, usePostEvent as useSave } from "./queries.ts";

/** What is wrong with the times of an event, each beside its own box. */
function timeProblems(when: string | undefined, ends: string | undefined): { starts?: string; ends?: string } {
  return {
    ...(when === undefined
      ? { starts: "Say when it starts." }
      : Date.parse(when) <= Date.now()
        ? { starts: "That is over already. Choose a later time." }
        : {}),
    ...(when !== undefined && ends !== undefined && Date.parse(ends) <= Date.parse(when)
      ? { ends: "The end has to be after the start." }
      : {}),
  };
}

/**
 * The event being written, and sending it. `onPosted` is called once it is
 * saved. With `offer`, `<public key>/<contentid>`, it is attached to that offer,
 * and has its title.
 */
export function usePostEvent(onPosted: () => void, offer?: string) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  // Images stay in the page until the event is saved, as those of a post do.
  const [images, setImages] = useState<readonly ChosenImage[]>([]);
  // What is missing is said only once the user tried to send it without.
  const [tried, setTried] = useState(false);
  const [problems, setProblems] = useState<ReturnType<typeof timeProblems>>({});
  const save = useSave();
  const busy = useFeedBusy();
  const titleProblem = offer === undefined ? eventTitleProblem(title) : undefined;
  const empty = [title, text, starts, ends].every((typed) => typed.trim() === "") && images.length === 0;
  return {
    title,
    setTitle,
    /** What is wrong with the title: that it is too long at once, and that there is none after a try. */
    titleProblem:
      titleProblem !== undefined && (tried || title.trim() !== "")
        ? `${titleProblem[0]!.toUpperCase()}${titleProblem.slice(1)}.`
        : undefined,
    text,
    setText,
    starts,
    setStarts: (local: string) => {
      setStarts(local);
      setProblems({});
    },
    startsProblem: unreadable(starts) ?? problems.starts,
    ends,
    setEnds: (local: string) => {
      setEnds(local);
      setProblems(({ starts: still }) => (still === undefined ? {} : { starts: still }));
    },
    endsProblem: unreadable(ends) ?? problems.ends,
    images,
    addImage: (image: ChosenImage) => setImages((all) => [...all, image]),
    /** Puts `next` in the place of the image with its id. */
    changeImage: (next: ChosenImage) => setImages((all) => all.map((i) => (i.id === next.id ? next : i))),
    dropImage: (id: number) => setImages((all) => all.filter((i) => i.id !== id)),
    error: save.error,
    /** Whether the event is being saved. Nothing can be typed or chosen then, or it would be lost. */
    saving: save.isPending,
    /** Whether there is something to send. What is missing in it is said when it is sent. */
    canSend: !busy && !empty && images.every((i) => i.problem === undefined),
    send: () => {
      const [when, until] = [utcOf(starts), utcOf(ends)];
      const wrong = timeProblems(when, until);
      setTried(true);
      setProblems(wrong);
      if (unreadable(ends) !== undefined) return;
      if (titleProblem !== undefined || when === undefined || Object.keys(wrong).length > 0) return;
      save.mutate(
        {
          ...(offer === undefined ? { title: title.trim() } : { offer }),
          when,
          ...(until === undefined ? {} : { ends: until }),
          text,
          images,
        },
        {
          onSuccess: () => {
            [setTitle, setText, setStarts, setEnds].forEach((set) => set(""));
            setTried(false);
            // One whose file was still being read when the event was sent is not in it.
            setImages((all) => all.filter((i) => !images.includes(i)));
            onPosted();
          },
        },
      );
    },
  };
}
