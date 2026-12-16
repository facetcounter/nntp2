import { useState } from "react";
import type { ChosenImage } from "./chosenImage.ts";
import { useFeedBusy, usePost } from "./queries.ts";
import { useReaders } from "./useReaders.ts";

/** The post being written, and sending it. `onPosted` is called once it is saved. */
export function useCompose(onPosted: () => void) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  // Images stay in the page until the post is saved. Nothing is written to me/ for one that is dropped.
  const [images, setImages] = useState<readonly ChosenImage[]>([]);
  const readers = useReaders();
  const post = usePost();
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
    send: () =>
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
        },
      ),
  };
}
