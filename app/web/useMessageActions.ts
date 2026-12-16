import { useRef, useState } from "react";
import { moveFocus } from "./focus.ts";
import { sameItem } from "./itemKey.ts";
import { lastError } from "./lastError.ts";
import { useEditMessage, useGroupsBusy, useRemoveMessage } from "./queries.ts";
import type { OwnActions } from "./useOwn.ts";

/** Shown after a message is removed. See "Published is permanent" in the content skill. */
const REMOVED = "Removed from your repository. If you had published it, copies may remain.";

/**
 * Editing and removing the user's own messages in one group, and what the last
 * one has to say. `heading` is the group's own, which gets the focus when what
 * had it is removed.
 */
export function useMessageActions() {
  const [notice, setNotice] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = useGroupsBusy();
  const [edit, remove] = [useEditMessage(), useRemoveMessage()];

  /** Waits for a change, then shows `after`. Reports whether it worked: `lastError` shows the error. */
  const done = async (change: Promise<unknown>, after?: string) => {
    const worked = await change.then(
      () => true,
      () => false,
    );
    setNotice(worked ? after : undefined);
    return worked;
  };

  const actions: OwnActions = {
    busy,
    isEditing: (ref) => edit.isPending && sameItem(edit.variables.ref, ref),
    edit: (ref, change) => done(edit.mutateAsync({ ref, ...change })),
    remove: async (ref, button) => {
      const worked = await done(remove.mutateAsync(ref), REMOVED);
      if (worked) moveFocus(button, heading.current);
      return worked;
    },
  };
  return { actions, notice, error: lastError([edit, remove]), heading };
}
