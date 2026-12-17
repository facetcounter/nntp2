import { useRef, useState } from "react";
import { removedNote } from "../../src/privacy.ts";
import { moveFocus } from "./focus.ts";
import { sameItem } from "./itemKey.ts";
import { lastError } from "./lastError.ts";
import { useEditMessage, useGroupsBusy, useRemoveMessage } from "./queries.ts";
import type { OwnActions } from "./useOwn.ts";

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
  const done = <Result>(change: Promise<Result>, after?: (result: Result) => string) =>
    change.then(
      (result) => {
        setNotice(after?.(result));
        return true;
      },
      () => {
        setNotice(undefined);
        return false;
      },
    );

  const actions: OwnActions = {
    busy,
    isEditing: (ref) => edit.isPending && sameItem(edit.variables.ref, ref),
    edit: (ref, change) => done(edit.mutateAsync({ ref, ...change })),
    remove: async (ref, button) => {
      const worked = await done(remove.mutateAsync(ref), ({ sent }) => removedNote(sent));
      if (worked) moveFocus(button, heading.current);
      return worked;
    },
  };
  return { actions, notice, error: lastError([edit, remove]), heading };
}
