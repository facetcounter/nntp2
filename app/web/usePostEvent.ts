import { useEffect, useState } from "react";
import { eventTitleProblem } from "../../src/events.ts";
import type { ChosenImage } from "./chosenImage.ts";
import { unreadable, utcOf } from "./localTime.ts";
import { useFeedBusy, usePostEvent as useSave, useStatus } from "./queries.ts";
import { takeInvite, useAskedToInvite } from "./usePage.ts";
import { usePeople } from "./usePeople.ts";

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
 * and has its title, and it is public. Any other is private when the user says so,
 * or when they came from "New event" on the page of a group.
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
  const [isPrivate, setPrivate] = useState(false);
  // What "New event" on a group did: who of it cannot be invited, or that the box had something in it.
  const [asked, setAsked] = useState<{ readonly left: readonly string[]; readonly kept: boolean }>();
  const group = useAskedToInvite();
  const invited = offer === undefined ? group : undefined;
  const { people, groups, ready, to, toggle, tick } = usePeople(isPrivate || invited !== undefined);
  const { data: status } = useStatus();
  const save = useSave();
  const busy = useFeedBusy();
  const titleProblem = offer === undefined ? eventTitleProblem(title) : undefined;
  const empty = [title, text, starts, ends].every((typed) => typed.trim() === "") && images.length === 0;
  // Waits until it is known who can be ticked. Undefined again once it is out of the address, so that the same link works twice.
  const [taken, setTaken] = useState<string>();
  const wanted = ready ? invited : undefined;
  if (wanted !== taken) {
    // React runs this again at once, before it draws anything.
    setTaken(wanted);
    if (wanted !== undefined) {
      const theirs = new Set(groups.find((g) => g.id === wanted)?.people.map((p) => p.publicKey));
      const inGroup = people.filter((p) => theirs.has(p.publicKey));
      if (empty) {
        setPrivate(true);
        tick(inGroup.filter((p) => p.why === undefined).map((p) => p.publicKey));
      }
      setAsked({ left: empty ? inGroup.filter((p) => p.why !== undefined).map((p) => p.name) : [], kept: !empty });
    }
  }
  useEffect(() => {
    if (taken !== undefined) takeInvite(taken);
  }, [taken]);
  return {
    isPrivate,
    setPrivate,
    /** Whom a private event could be for. */
    people,
    toggle,
    /** Whether anyone could answer a private event: they need the key in the user's own profile. */
    canAnswer: status?.profile?.encryptKey !== undefined,
    /** The names of those in the group that the user came from who cannot be invited. */
    left: asked?.left ?? [],
    /** Whether the user came from a group while something was written here, which stayed as it was. */
    kept: asked?.kept === true && !empty,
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
    canSend: !busy && !empty && (!isPrivate || to.length > 0) && images.every((i) => i.problem === undefined),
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
          ...(isPrivate ? { with: to } : {}),
        },
        {
          onSuccess: () => {
            [setTitle, setText, setStarts, setEnds].forEach((set) => set(""));
            setTried(false);
            setPrivate(false);
            tick([]);
            setAsked(undefined);
            // One whose file was still being read when the event was sent is not in it.
            setImages((all) => all.filter((i) => !images.includes(i)));
            onPosted();
          },
        },
      );
    },
  };
}
