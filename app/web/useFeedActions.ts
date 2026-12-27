import { useRef, useState } from "react";
import { removedNote } from "../../src/privacy.ts";
import type { Sent } from "../types.ts";
import type { Edit } from "./api.ts";
import { moveFocus } from "./focus.ts";
import { sameItem } from "./itemKey.ts";
import { outcomeOf } from "./lastError.ts";
import { useEdit, useFeedBusy, useReact, useRemove, useReply, useUnreact } from "./queries.ts";

/** What a thread can do to your content, each returning whether it worked. A removal that only asked did not. */
export interface FeedActions {
  readonly busy: boolean;
  /** Whether a reply to this item, or an edit of it, is being saved. */
  readonly isReplying: (ref: string) => boolean;
  readonly isEditing: (ref: string) => boolean;
  readonly reply: (ref: string, text: string) => Promise<boolean>;
  readonly react: (ref: string, emoji: string, remove: boolean) => Promise<boolean>;
  readonly edit: (ref: string, change: Omit<Edit, "ref">) => Promise<boolean>;
  /**
   * `button` is the one that asked, which goes when the item does. `confirm`
   * says that the user saw what the verb would otherwise ask first.
   */
  readonly remove: (ref: string, button: Element | null, confirm?: boolean) => Promise<boolean>;
}

const removed = ({ sent, question }: { readonly sent: Sent; readonly question?: string }) =>
  // The page did not know of this when it asked. It does now, so removing it again says so.
  question === undefined ? removedNote(sent) : `Nothing was removed. ${question}`;

/**
 * The changes that every thread in the feed shares, and what the last one has
 * to say: a notice, or the error when it failed. `heading` is the feed's own,
 * which gets the focus when what had it is removed.
 */
export function useFeedActions() {
  const [notice, setNotice] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = useFeedBusy();
  const [reply, react, unreact, edit, remove] = [useReply(), useReact(), useUnreact(), useEdit(), useRemove()];

  /** Waits for a change, then shows `after`. Reports whether it worked. */
  const done = <Result>(change: Promise<Result>, after?: (result: Result) => string) =>
    change.then(
      (result) => {
        setNotice(after?.(result));
        return true;
      },
      // `outcome` has the error.
      () => {
        setNotice(undefined);
        return false;
      },
    );

  const actions: FeedActions = {
    busy,
    // Any version: the feed can have a newer one before the change has ended.
    isReplying: (ref) => reply.isPending && sameItem(reply.variables.ref, ref),
    isEditing: (ref) => edit.isPending && sameItem(edit.variables.ref, ref),
    reply: (ref, text) => done(reply.mutateAsync({ ref, text })),
    react: (ref, emoji, remove) =>
      remove ? done(unreact.mutateAsync({ ref, emoji }), removed) : done(react.mutateAsync({ ref, emoji })),
    edit: (ref, change) => done(edit.mutateAsync({ ref, ...change })),
    remove: async (ref, button, confirm = false) => {
      const change = remove.mutateAsync(confirm ? { ref, confirm } : ref);
      const gone = (await done(change, removed)) && (await change).question === undefined;
      // After a question the item is still there, and so is the button.
      if (gone) moveFocus(button, heading.current);
      return gone;
    },
  };
  const outcome = outcomeOf([reply, react, unreact, edit, remove], notice);
  return { actions, outcome, notice, error: outcome.error, heading };
}
