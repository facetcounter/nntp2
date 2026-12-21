/// <reference types="vite/client" />
import "emoji-picker-element";
import type { Picker } from "emoji-picker-element";
import type { EmojiClickEvent } from "emoji-picker-element/shared";
// The list, in a file that this computer serves. The picker would otherwise fetch it from a public server.
import dataSource from "emoji-picker-element-data/en/emojibase/data.json?url";
import { useEffect, useRef } from "react";
import { useLatest } from "./useLatest.ts";

declare module "react" {
  // React keeps its elements in a namespace, and that is the one place to add the picker's.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "emoji-picker": React.DetailedHTMLProps<React.HTMLAttributes<Picker>, Picker> & { "data-source": string };
    }
  }
}

/** Every emoji there is, to search and choose from. Draw it only while it shows: each one reads the whole list. */
export function AllEmoji({ onPick }: { onPick: (emoji: string) => void }) {
  const picker = useRef<Picker>(null);
  const pick = useLatest(onPick);
  // The element is not React's, and says what was chosen with an event of its own.
  useEffect(() => {
    const element = picker.current;
    const chosen = (event: EmojiClickEvent) => {
      if (event.detail.unicode !== undefined) pick.current(event.detail.unicode);
    };
    element?.addEventListener("emoji-click", chosen);
    return () => element?.removeEventListener("emoji-click", chosen);
  }, [pick]);
  return <emoji-picker ref={picker} data-source={dataSource} />;
}
