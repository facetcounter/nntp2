import { useId } from "react";
import { MOTION_REMOVED, SENT_NOTE } from "../../src/privacy.ts";
import { LinkFinder, LinkHint } from "./LinkFinder.tsx";
import { SameReaders } from "./Readers.tsx";
import { useLinkFinder } from "./useLinkFinder.ts";
import { type OwnActions, type OwnItem, useOwn } from "./useOwn.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { Hint } from "./ui/Hint.tsx";

/** Shown before an edit is saved. Matches `edited` in src/own/items.ts. */
const EDIT_NOTE = "Earlier versions stay in your repository, and anyone who fetched them may keep them.";

const ASK = {
  post: "Remove this post?",
  offer: "Remove this offer?",
  event: "Remove this event?",
  reply: "Remove this reply?",
  message: "Remove this message?",
  motion: "Remove this vote?",
  title: "Remove this change of the title?",
};
type What = keyof typeof ASK;
type Owning = ReturnType<typeof useOwn>;

/** A message, and for your own, "Edit" and "Remove" under it. In a thread they are in the line that has "Reply". */
export function Own(props: { item: OwnItem; what: What; actions: OwnActions; children: React.ReactNode }) {
  const { item, what, actions, children } = props;
  const own = useOwn(item, what === "post", actions);
  if (!item.mine) return <>{children}</>;
  if (own.mode === "edit") return <EditOwn item={item} what={what} own={own} />;
  return (
    <>
      {children}
      <Actions>
        <OwnControls item={item} what={what} own={own} actions={actions} />
      </Actions>
    </>
  );
}

/**
 * In the place of an item of your own while it is edited: a box with its text,
 * and for a post, an offer or an event one with its title. `children` is what
 * else can be changed.
 */
export function EditOwn(props: { item: OwnItem; what: What; own: Owning; children?: React.ReactNode }) {
  const { item, what, own, children } = props;
  /** What needs its title, and not its text. */
  const isTitled = what === "offer" || what === "event";
  const { title, setTitle, text, setText, box } = own;
  // A message is always private, and says so nowhere.
  const offered = what !== "message" && item.private === undefined;
  const finder = useLinkFinder({ box, text, setText, offered });
  const hint = useId();
  return (
    <form
      className="compose"
      aria-busy={own.saving}
      onSubmit={(e) => {
        e.preventDefault();
        own.save();
      }}
    >
      {(what === "post" || isTitled) && (
        <input
          aria-label="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          readOnly={own.saving}
          placeholder={isTitled ? "Title" : "Title (optional)"}
        />
      )}
      <textarea
        ref={box}
        aria-label="Text"
        aria-describedby={offered ? hint : undefined}
        value={text}
        onChange={finder.typed}
        readOnly={own.saving}
        rows={3}
        required={!isTitled}
      />
      {children}
      <LinkHint finder={finder} id={hint} />
      <SameReaders of={item.private} what={what === "event" ? "event" : "edit"} />
      <Actions>
        <Button type="submit" busy={own.saving} waiting="Saving…" disabled={!own.canSave}>
          Save
        </Button>
        <Act disabled={own.saving} onClick={own.cancel}>
          Cancel
        </Act>
        <LinkFinder finder={finder} disabled={own.saving} />
        <Hint>{EDIT_NOTE}</Hint>
      </Actions>
    </form>
  );
}

/**
 * "Edit" and "Remove", for a line of controls, and the question that "Remove"
 * asks. `stays` is what else to say in it, about what removing leaves behind.
 */
export function OwnControls(props: {
  item: OwnItem;
  what: What;
  own: Owning;
  actions: OwnActions;
  stays?: string | undefined;
}) {
  const { item, what, own, actions, stays } = props;
  const { opener, removeButton } = own;
  return (
    <>
      {item.text !== undefined && (
        <Act ref={opener} onClick={own.edit}>
          Edit
        </Act>
      )}
      <Act ref={removeButton} onClick={own.askRemove}>
        Remove
      </Act>
      {own.mode === "remove" && (
        <Dialog title={ASK[what]} onClose={own.cancel}>
          <p>Remove this from your repository, every version of it?</p>
          <p>{SENT_NOTE[item.sent ?? "maybe"]}</p>
          {what === "motion" && <p>{MOTION_REMOVED}</p>}
          {stays !== undefined && <p>{stays}</p>}
          <Actions>
            <Act onClick={own.cancel}>Cancel</Act>
            <Button danger disabled={actions.busy} onClick={() => own.remove(stays !== undefined)}>
              Remove
            </Button>
          </Actions>
        </Dialog>
      )}
    </>
  );
}
