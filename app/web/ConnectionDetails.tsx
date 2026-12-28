/** What is known about one connection, in its dialog: who follows whom since when, how well, and how often each answered. */
import { useLayoutEffect, useRef } from "react";
import { followedYouSince, followsYou, knowsYou, youFollowedSince } from "../../src/trust.ts";
import type { ConnectionView } from "../types.ts";
import { day } from "./common.tsx";
import { answersInWords } from "./GhostPage.tsx";
import { connectionName } from "./names.ts";
import { useConnection } from "./queries.ts";
import { ChooseTrust } from "./Trust.tsx";
import { useTrustChoice } from "./useTrustChoice.ts";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";

export function Known({ c }: { c: ConnectionView }) {
  const { data, error } = useConnection(c.connection.publicKey);
  const name = connectionName(c);
  const theirs = data?.theirs;
  return (
    <div data-testid="known">
      <ErrorText error={error} />
      {data?.since !== undefined && <p>{youFollowedSince(name, day(data.since))}</p>}
      {theirs !== undefined && (
        <p>
          {theirs.since === undefined ? followsYou(name, theirs.follows) : followedYouSince(name, day(theirs.since))}
        </p>
      )}
      {theirs?.trust !== undefined && <p>{knowsYou(name, theirs.trust)}</p>}
      {data !== undefined && data.answered.count > 0 && <p>{answersInWords("You", name, data.answered)}</p>}
      {data !== undefined && data.answers.count > 0 && <p>{answersInWords(name, "you", data.answers)}</p>}
    </div>
  );
}

/** The step for how well the user knows them, which is saved and published together. */
export function TrustForm({ c }: { c: ConnectionView }) {
  const { choice, choose, changed, saving, error, save } = useTrustChoice(c);
  const form = useRef<HTMLFormElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const isSaved = !changed && !saving;
  // The button is off once there is nothing more to save.
  useLayoutEffect(() => {
    if (isSaved && document.activeElement === button.current) form.current?.querySelector("select")?.focus();
  }, [isSaved]);
  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <ChooseTrust value={choice} onChange={choose} disabled={saving} />
      <ErrorText error={error} />
      <Actions>
        <Button ref={button} type="submit" busy={saving} waiting="Saving…" disabled={!changed}>
          Save and publish
        </Button>
      </Actions>
    </form>
  );
}
