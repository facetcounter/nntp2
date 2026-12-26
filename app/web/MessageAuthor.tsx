import { useId } from "react";
import type { ItemView } from "../types.ts";
import { everyVersion } from "./itemKey.ts";
import { shortKey } from "./names.ts";
import { messageAbout } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { Hint } from "./ui/Hint.tsx";

/** What to call whoever wrote an offer or an event. */
export const authorOf = (item: ItemView): string => item.name ?? shortKey(item.author);

/**
 * On someone's offer or event: opens the chat with them, with words about it
 * in the box. They can be written to only when they read you.
 */
export function MessageAuthor({ item, readsYou }: { item: ItemView; readsYou: boolean }) {
  const name = authorOf(item);
  const why = useId();
  return (
    <>
      <Act
        disabled={!readsYou}
        aria-describedby={readsYou ? undefined : why}
        onClick={() => {
          location.hash = messageAbout(everyVersion(item));
        }}
      >
        Message {name}
      </Act>
      {!readsYou && <Hint id={why}>{name} does not read you, so you cannot message them.</Hint>}
    </>
  );
}
