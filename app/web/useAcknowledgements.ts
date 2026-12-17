import { useRef, useState } from "react";
import {
  acknowledgedLine,
  acknowledgeWarning,
  CONFIRMED_COPY,
  ownAcknowledgement,
  removedNote,
} from "../../src/privacy.ts";
import type { AcknowledgementView, ItemView } from "../types.ts";
import { moveFocus } from "./focus.ts";
import { everyVersion } from "./itemKey.ts";
import { shortKey } from "./names.ts";
import { useAcknowledge, useConfirm, useFeedBusy, useUnacknowledge } from "./queries.ts";
import { useToldOnce } from "./useToldOnce.ts";

/** What `useToldOnce` keeps under, once the user knows what an acknowledgement tells. */
export const TOLD_ACKNOWLEDGING = "told-about-acknowledging";

/**
 * Who acknowledged `item`, and what the user can do about it: acknowledge
 * someone else's item, or take that back, and confirm each acknowledgement of
 * their own. See "Acknowledgements" in the README.
 */
export function useAcknowledgements(item: ItemView, acknowledgements: readonly AcknowledgementView[] = []) {
  const busy = useFeedBusy();
  const [acknowledge, confirm, unacknowledge] = [useAcknowledge(), useConfirm(), useUnacknowledge()];
  const [notice, setNotice] = useState<string>();
  /** What has the focus when a "Confirm" button goes. */
  const list = useRef<HTMLDivElement>(null);
  const author = item.name ?? shortKey(item.author);
  const mine = acknowledgements.find((a) => a.mine);
  const unconfirmed = item.mine ? acknowledgements.filter((a) => !a.confirmed) : [];
  const run = () => {
    setNotice(undefined);
    acknowledge.mutate(item.key);
  };
  // What is private is sealed to its readers, and the warning is about everyone who follows you.
  const told = useToldOnce(TOLD_ACKNOWLEDGING, run);
  const confirmOne = async (key: string) => {
    setNotice(undefined);
    const from = document.activeElement;
    await confirm.mutateAsync(key);
    moveFocus(from, list.current);
  };
  return {
    /** "Acknowledged by …", of everyone but you. */
    line: acknowledgedLine(acknowledgements.filter((a) => !a.mine)),
    /** On someone else's item that you acknowledged, what yours says. */
    own: mine === undefined ? undefined : ownAcknowledgement(mine, author),
    /** Whether you can acknowledge it: it is someone else's, and its file is in a copy you have. */
    canAcknowledge: !item.mine && !item.ghost,
    /** On your own item, each acknowledgement that you have not confirmed. */
    unconfirmed,
    list,
    busy,
    told,
    warning: acknowledgeWarning(author),
    notice,
    acknowledge: () => (item.private === undefined ? told.start() : run()),
    confirm: (key: string) => void confirmOne(key).catch(() => undefined),
    /** Confirms one after the other, and stops at the first that fails. */
    confirmAll: () =>
      void (async () => {
        for (const { key } of unconfirmed) await confirmOne(key);
      })().catch(() => undefined),
    takeBack: () => {
      setNotice(undefined);
      unacknowledge.mutate(everyVersion(item), {
        onSuccess: ({ sent, confirmed }) =>
          setNotice(confirmed ? `${removedNote(sent)} ${CONFIRMED_COPY}` : removedNote(sent)),
      });
    },
  };
}
