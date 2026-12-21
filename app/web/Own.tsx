import { MOTION_REMOVED, SENT_NOTE } from "../../src/privacy.ts";
import { SameReaders } from "./Readers.tsx";
import { type OwnActions, type OwnItem, useOwn } from "./useOwn.ts";
import { Dialog } from "./ui/Dialog.tsx";

/** Shown before an edit is saved. Matches `edited` in src/own/items.ts. */
const EDIT_NOTE = "Earlier versions stay in your repository, and anyone who fetched them may keep them.";

const ASK = {
  post: "Remove this post?",
  reply: "Remove this reply?",
  message: "Remove this message?",
  motion: "Remove this vote?",
};

/**
 * An item, and for your own, "Edit" and "Remove". Editing replaces the item
 * with a box holding its text, and for a post its title, until it is saved.
 */
export function Own(props: { item: OwnItem; what: keyof typeof ASK; actions: OwnActions; children: React.ReactNode }) {
  const { item, what, actions } = props;
  const isPost = what === "post";
  const { mode, title, setTitle, text, setText, opener, box, removeButton, ...own } = useOwn(item, isPost, actions);
  if (!item.mine) return <>{props.children}</>;
  if (mode === "edit") {
    return (
      <form
        className="compose"
        aria-busy={own.saving}
        onSubmit={(e) => {
          e.preventDefault();
          own.save();
        }}
      >
        {isPost && (
          <input
            aria-label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            readOnly={own.saving}
            placeholder="Title (optional)"
          />
        )}
        <textarea
          ref={box}
          aria-label="Text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          readOnly={own.saving}
          rows={3}
          required
        />
        <SameReaders of={item.private} what="edit" />
        <div className="row">
          <button type="submit" disabled={!own.canSave}>
            {own.saving ? "Saving…" : "Save"}
          </button>
          <button type="button" className="secondary" disabled={own.saving} onClick={own.cancel}>
            Cancel
          </button>
          <span className="muted small">{EDIT_NOTE}</span>
        </div>
      </form>
    );
  }
  return (
    <>
      {props.children}
      <div className="row own">
        {item.text !== undefined && (
          <button ref={opener} className="link small" onClick={own.edit}>
            Edit
          </button>
        )}
        <button ref={removeButton} className="link small" onClick={own.askRemove}>
          Remove
        </button>
      </div>
      {mode === "remove" && (
        <Dialog title={ASK[what]} onClose={own.cancel}>
          <p>Remove this from your repository, every version of it?</p>
          <p>{SENT_NOTE[item.sent ?? "maybe"]}</p>
          {what === "motion" && <p>{MOTION_REMOVED}</p>}
          <div className="row end">
            <button className="secondary" onClick={own.cancel}>
              Cancel
            </button>
            <button disabled={actions.busy} onClick={own.remove}>
              Remove
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
