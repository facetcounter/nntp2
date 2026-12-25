import { useRef, useState } from "react";
import { offerTitleProblem } from "../../src/offers.ts";
import type { ItemView } from "../types.ts";
import { usePanelFocus } from "./focus.ts";
import { everyVersion } from "./itemKey.ts";
import type { FeedActions } from "./useFeedActions.ts";

/** What of the user's own can be edited and removed: a post, an offer, a reply or a message. */
export type OwnItem = Pick<ItemView, "key" | "mine" | "title" | "text" | "private" | "sent">;
/** What doing that takes. */
export type OwnActions = Pick<FeedActions, "busy" | "isEditing" | "edit" | "remove">;

/**
 * Editing and removing one item of your own. An edit starts from the item as
 * it is, and stays open until it is saved. Only a post and an offer have a
 * title to send. An offer needs its title, and not its text.
 * With no item, where one is missing from a thread, there is nothing to do.
 */
export function useOwn(item: OwnItem | undefined, isPost: boolean, actions: OwnActions, isOffer = false) {
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const { opener, box } = usePanelFocus<HTMLTextAreaElement>(mode === "edit");
  const removeButton = useRef<HTMLButtonElement>(null);
  return {
    mode,
    title,
    setTitle,
    text,
    setText,
    /** For the "Edit" button, the box it opens, and the "Remove" button. */
    opener,
    box,
    removeButton,
    edit: () => {
      setTitle(item?.title ?? "");
      setText(item?.text ?? "");
      setMode("edit");
    },
    askRemove: () => setMode("remove"),
    cancel: () => setMode("view"),
    /** Whether the edit is being saved. Nothing can be typed then, or it would be lost. */
    saving: item !== undefined && actions.isEditing(item.key),
    canSave: !actions.busy && (isOffer ? offerTitleProblem(title) === undefined : text.trim() !== ""),
    save: () => {
      if (item === undefined) return;
      // The edit says who it leaves out, so saving it is a yes to that.
      const leaveOut = item.private !== undefined && item.private.leftOut.length > 0;
      const change = { ...(isPost || isOffer ? { title } : {}), text, ...(leaveOut ? { leaveOut } : {}) };
      void actions.edit(item.key, change).then((ok) => ok && setMode("view"));
    },
    /** Removes every version, and stops asking at once. */
    remove: () => {
      setMode("view");
      if (item === undefined) return;
      void actions.remove(everyVersion(item), removeButton.current);
    },
  };
}
