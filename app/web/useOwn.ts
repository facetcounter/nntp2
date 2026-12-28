import { useRef, useState } from "react";
import type { ItemView } from "../types.ts";
import { usePanelFocus } from "./focus.ts";
import { everyVersion } from "./itemKey.ts";
import type { FeedActions } from "./useFeedActions.ts";

/** What of the user's own can be edited and removed: a post, an offer, an event, a reply or a message. */
export type OwnItem = Pick<ItemView, "key" | "mine" | "title" | "text" | "private" | "sent">;
/** What doing that takes. */
export type OwnActions = Pick<FeedActions, "busy" | "isEditing" | "edit" | "remove">;

/** What is different about editing an offer or an event, which needs its title and not its text. */
export interface Titled {
  /** Why it cannot have this title, or undefined when it can. */
  readonly titleProblem: (title: string) => string | undefined;
  /** What else the edit changes. Undefined while that cannot be saved. */
  readonly more?: { readonly ends?: string | null } | undefined;
  /** Called when an edit starts. */
  readonly onEdit?: () => void;
}

/**
 * Editing and removing one item of your own. An edit starts from the item as
 * it is, and stays open until it is saved. Only a post, an offer and an event
 * have a title to send, and `titled` is for the last two.
 * With no item, where one is missing from a thread, there is nothing to do.
 */
export function useOwn(item: OwnItem | undefined, isPost: boolean, actions: OwnActions, titled?: Titled) {
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  // The version that the edit starts from. A newer one can arrive while it is open, and is not to be written over.
  const [from, setFrom] = useState("");
  const { opener, box } = usePanelFocus<HTMLTextAreaElement>(mode === "edit");
  const removeButton = useRef<HTMLButtonElement>(null);
  const canSaveMore = titled === undefined || !("more" in titled) || titled.more !== undefined;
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
      setFrom(item?.key ?? "");
      setTitle(item?.title ?? "");
      setText(item?.text ?? "");
      titled?.onEdit?.();
      setMode("edit");
    },
    askRemove: () => setMode("remove"),
    cancel: () => setMode("view"),
    /** Whether the edit is being saved. Nothing can be typed then, or it would be lost. */
    saving: item !== undefined && actions.isEditing(item.key),
    canSave:
      !actions.busy &&
      (titled === undefined ? text.trim() !== "" : titled.titleProblem(title) === undefined && canSaveMore),
    save: () => {
      if (item === undefined) return;
      // The edit says who it leaves out, so saving it is a yes to that. A private event leaves nobody out.
      const leaveOut = titled === undefined && item.private !== undefined && item.private.leftOut.length > 0;
      const change = {
        ...(isPost || titled !== undefined ? { title } : {}),
        text,
        ...titled?.more,
        ...(leaveOut ? { leaveOut } : {}),
      };
      void actions.edit(from, change).then((ok) => ok && setMode("view"));
    },
    /** Removes every version, and stops asking at once. `confirm` is as in `FeedActions`. */
    remove: (confirm = false) => {
      setMode("view");
      if (item === undefined) return;
      void actions.remove(everyVersion(item), removeButton.current, confirm);
    },
  };
}
