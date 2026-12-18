import { useState } from "react";
import { removedNote, trustmarkNote } from "../../src/privacy.ts";
import type { ItemView, TrustmarkView } from "../types.ts";
import { everyVersion } from "./itemKey.ts";
import { useFeedBusy, useTrust, useUntrust } from "./queries.ts";

/**
 * What the user can do about someone else's `item`: say that they believe what
 * it says, which asks first each time, or take that back. Marks the version on
 * the screen, so a newer one that a fetch brings is not marked unread.
 */
export function useTrustmark(item: ItemView, what: "post" | "reply", marks: readonly TrustmarkView[] = []) {
  const busy = useFeedBusy();
  const [trust, untrust] = [useTrust(), useUntrust()];
  /** The version that the open box is about. */
  const [asked, setAsked] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const mine = marks.find((m) => m.mine);
  const holds = mine !== undefined && !mine.otherText;
  return {
    label: holds ? "Take back your mark" : mine ? "Mark this version as trustworthy" : "Mark as trustworthy",
    note: trustmarkNote(item, what),
    busy,
    notice,
    asking: asked !== undefined,
    press: () => {
      if (busy) return;
      setNotice(undefined);
      if (!holds) setAsked(item.key);
      else untrust.mutate(everyVersion(item), { onSuccess: ({ sent }) => setNotice(removedNote(sent)) });
    },
    mark: () => {
      if (asked !== undefined) trust.mutate(asked);
      setAsked(undefined);
    },
    cancel: () => setAsked(undefined),
  };
}
