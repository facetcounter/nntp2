import { useId } from "react";
import type { PrivateView, ReactionView } from "../types.ts";
import { AllEmoji } from "./AllEmoji.tsx";
import { SameReaders } from "./Readers.tsx";
import type { FeedActions } from "./useFeedActions.ts";
import { useRespond } from "./useRespond.ts";

/** The emoji offered in the row. Every other one is in the picker, and any that someone used shows too. */
const OFFERED = ["👍", "❤️", "😂", "🎉", "😮", "😢"];

/** What a reaction's button is called: what it shows, then who. A count of people you have no name for is all there is. */
function reactionLabel({ emoji, count, names }: ReactionView): string {
  const shown = `${emoji} ${count}`;
  return names.length === 0 ? shown : `${shown}, ${new Intl.ListFormat().format(names)}`;
}

/** The reactions on one item, the emoji to add, the picker with every emoji, and the reply box. `children` is what else it can do, beside "Reply". */
export function Respond({
  reactions,
  refKey,
  isPrivate,
  actions,
  children,
}: {
  reactions: readonly ReactionView[];
  refKey: string;
  /** Who can read what this responds to, when not everyone can. */
  isPrivate: PrivateView | undefined;
  actions: FeedActions;
  children?: React.ReactNode;
}) {
  const { replying, text, setText, opener, box, picker, add, more, ...respond } = useRespond(refKey, actions);
  const pickerId = useId();
  const used = new Set(reactions.map((r) => r.emoji));
  return (
    <div className="respond">
      <div className="row reactions">
        {reactions.map((r) => (
          <button
            key={r.emoji}
            className={r.mine ? "reaction mine" : "reaction"}
            aria-pressed={r.mine}
            aria-label={reactionLabel(r)}
            title={r.names.length > 0 ? r.names.join(", ") : undefined}
            disabled={actions.busy}
            onClick={() => void actions.react(refKey, r.emoji, r.mine)}
          >
            {r.emoji} {r.count}
          </button>
        ))}
        {OFFERED.filter((e) => !used.has(e)).map((e) => (
          <button
            key={e}
            className="reaction"
            aria-label={`React with ${e}`}
            disabled={actions.busy}
            onClick={(event) => respond.react(e, event.currentTarget)}
          >
            {e}
          </button>
        ))}
        <button ref={add} className="reaction" popoverTarget={pickerId} aria-label="More emoji">
          …
        </button>
        <button ref={opener} className="link small" onClick={respond.toggle}>
          Reply
        </button>
        {children}
      </div>
      <div ref={picker} id={pickerId} popover="auto" className="picker" onToggle={respond.toggled}>
        {more && <AllEmoji onPick={respond.pick} />}
      </div>
      {replying && (
        <form
          className="compose"
          aria-busy={respond.saving}
          onSubmit={(e) => {
            e.preventDefault();
            respond.send();
          }}
        >
          <textarea
            ref={box}
            aria-label="Reply"
            value={text}
            onChange={(e) => setText(e.target.value)}
            readOnly={respond.saving}
            rows={2}
            placeholder="Write a reply"
            required
          />
          <SameReaders of={isPrivate} what="reply" />
          <div className="row">
            <button type="submit" disabled={!respond.canSend}>
              {respond.saving ? "Saving…" : "Reply"}
            </button>
            <button type="button" className="secondary" disabled={respond.saving} onClick={respond.cancel}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
