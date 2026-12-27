import { useLayoutEffect, useRef, useState } from "react";
import type { ChosenImage } from "./chosenImage.ts";
import { useFeedBusy, usePost } from "./queries.ts";
import { useReaders } from "./useReaders.ts";

/** What a post starts as, before the user changes it. */
export interface Draft {
  readonly text: string;
  /** The public keys that it is for. Absent: it is public. */
  readonly to?: readonly string[];
}

/** The post being written, and sending it. `onPosted` is called once it is saved. */
export function useCompose(onPosted: () => void, draft?: Draft) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState(draft?.text ?? "");
  // Images stay in the page until the post is saved. Nothing is written to me/ for one that is dropped.
  const [images, setImages] = useState<readonly ChosenImage[]>([]);
  const readers = useReaders(draft?.to);
  const post = usePost();
  // `isPending` is as old as the last drawing of the page, and a second press can come before the next one.
  const sending = useRef(false);
  const [ended, setEnded] = useState(0);
  // Only once the page is drawn without the post that was sent, or a press just before would send it again.
  useLayoutEffect(() => {
    sending.current = false;
  }, [ended]);
  const busy = useFeedBusy();
  const empty = text.trim() === "" && images.length === 0;
  // Images are public files.
  const privateImages = readers.isPrivate && images.length > 0;
  return {
    title,
    setTitle,
    text,
    setText,
    images,
    readers,
    /** Whether there are images that a private post cannot have. */
    privateImages,
    addImage: (image: ChosenImage) => setImages((all) => [...all, image]),
    /** Puts `next` in the place of the image with its id. */
    changeImage: (next: ChosenImage) => setImages((all) => all.map((i) => (i.id === next.id ? next : i))),
    dropImage: (id: number) => setImages((all) => all.filter((i) => i.id !== id)),
    error: post.error,
    /** Whether the post is being saved. Nothing can be typed or chosen then, or it would be lost. */
    saving: post.isPending,
    canSend: !busy && !empty && !privateImages && images.every((i) => i.problem === undefined),
    /** Does nothing while the post is being saved: its button keeps the focus, and can be pressed. */
    send: () => {
      if (sending.current) return;
      sending.current = true;
      post.mutate(
        {
          ...(title.trim() === "" ? {} : { title }),
          text,
          images,
          ...(readers.to === undefined ? {} : { to: readers.to }),
        },
        {
          onSuccess: () => {
            setTitle("");
            setText("");
            // One whose file was still being read when the post was sent is not in it.
            setImages((all) => all.filter((i) => !images.includes(i)));
            readers.reset();
            onPosted();
          },
          onSettled: () => setEnded((n) => n + 1),
        },
      );
    },
  };
}
