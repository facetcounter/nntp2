import { useId } from "react";
import type { PrivateView, ReactionView } from "../types.ts";
import { AllEmoji } from "./AllEmoji.tsx";
import { LinkFinder, LinkHint } from "./LinkFinder.tsx";
import { SameReaders } from "./Readers.tsx";
import type { FeedActions } from "./useFeedActions.ts";
import { useLinkFinder } from "./useLinkFinder.ts";
import { useRespond } from "./useRespond.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";

/** The emoji that "React" offers first. Every other one is behind "More emoji". */
const OFFERED = ["👍", "❤️", "😂", "🎉", "😮", "😢"];

/** What a reaction's button is called: what it shows, then who. A count of people you have no name for is all there is. */
function reactionLabel({ emoji, count, names }: ReactionView): string {
  const shown = `${emoji} ${count}`;
  return names.length === 0 ? shown : `${shown}, ${new Intl.ListFormat().format(names)}`;
}

/**
 * The one line of controls under an item: the reactions it has, "React",
 * "Reply", and as `children` what else can be done with it. The reply box
 * opens under the line. Without `reactions`, on something that shows none,
 * there is no "React" either. With `closed` nothing can be added: it is
 * not here, so nothing says whether an answer to it may be public.
 */
export function Respond({
  reactions: given,
  refKey,
  isPrivate,
  actions,
  closed = false,
  children,
}: {
  reactions?: readonly ReactionView[];
  refKey: string;
  /** Who can read what this responds to, when not everyone can. */
  isPrivate: PrivateView | undefined;
  actions: FeedActions;
  closed?: boolean;
  children?: React.ReactNode;
}) {
  const { replying, text, setText, opener, box, picker, add, all, ...respond } = useRespond(refKey, actions);
  const pickerId = useId();
  const reactions = given ?? [];
  const used = new Set(reactions.map((r) => r.emoji));
  return (
    <>
      <Actions>
        {reactions.map((r) => (
          <Act
            key={r.emoji}
            bare
            aria-pressed={r.mine}
            aria-label={reactionLabel(r)}
            title={r.names.length > 0 ? r.names.join(", ") : undefined}
            {...respond.waits(r.emoji)}
            // Not `disabled`: taking back the user's own can lead here, and the button pressed keeps the focus.
            {...(closed && !r.mine ? { "aria-disabled": true } : {})}
            onClick={(e) => {
              if (!closed || r.mine) respond.press(r, e.currentTarget);
            }}
          >
            {/* No space: beside other reactions, "👍 2 🎉 1" does not say which count is whose. */}
            {r.emoji}
            {r.count}
          </Act>
        ))}
        {given !== undefined && !closed && (
          <Act ref={add} popoverTarget={pickerId}>
            React
          </Act>
        )}
        {!closed && (
          <Act ref={opener} onClick={respond.toggle}>
            Reply
          </Act>
        )}
        {children}
      </Actions>
      {given !== undefined && !closed && (
        <div ref={picker} id={pickerId} popover="auto" className="picker" onToggle={respond.toggled}>
          <Actions>
            {/* One that is there already is pressed in the line, where it says how many gave it. */}
            {OFFERED.filter((e) => !used.has(e)).map((e) => (
              <Act key={e} bare aria-label={`React with ${e}`} {...respond.waits(e)} onClick={() => respond.pick(e)}>
                {e}
              </Act>
            ))}
            <Act aria-expanded={all} onClick={respond.toggleAll}>
              More emoji
            </Act>
          </Actions>
          {all && <AllEmoji onPick={respond.pick} />}
        </div>
      )}
      {replying && !closed && <ReplyForm isPrivate={isPrivate} box={box} text={text} setText={setText} {...respond} />}
    </>
  );
}

/** The box that writes a reply. What is typed in it is kept above, for when it is closed and opened again. */
function ReplyForm({
  isPrivate,
  box,
  text,
  setText,
  saving,
  canSend,
  send,
  cancel,
}: { isPrivate: PrivateView | undefined } & Pick<
  ReturnType<typeof useRespond>,
  "box" | "text" | "setText" | "saving" | "canSend" | "send" | "cancel"
>) {
  const finder = useLinkFinder({ box, text, setText, offered: isPrivate === undefined });
  const hint = useId();
  return (
    <form
      className="compose"
      aria-busy={saving}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <textarea
        ref={box}
        aria-label="Reply"
        aria-describedby={finder.offered ? hint : undefined}
        value={text}
        onChange={finder.typed}
        readOnly={saving}
        rows={2}
        placeholder="Write a reply"
        required
      />
      <LinkHint finder={finder} id={hint} />
      <SameReaders of={isPrivate} what="reply" />
      <Actions>
        <Button type="submit" busy={saving} waiting="Saving…" disabled={!canSend}>
          Reply
        </Button>
        <Act disabled={saving} onClick={cancel}>
          Cancel
        </Act>
        <LinkFinder finder={finder} disabled={saving} />
      </Actions>
    </form>
  );
}
