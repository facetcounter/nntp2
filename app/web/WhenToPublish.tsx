/** Choosing when what you write is published: when you press "Publish", or at once. */
import { useId, useState } from "react";
import { AT_ONCE_NOTES, INDEX_NOTE, sectionOf } from "../../src/privacy.ts";
import type { PublishState } from "../types.ts";
import { Dialog, ErrorText } from "./common.tsx";
import { hasProfile, SECTIONS, Stopping, Unpublished, WARNINGS } from "./Publish.tsx";
import { useAtOnce, useChoosePublish, usePublishState } from "./queries.ts";
import { useAskBeforePublishing } from "./useAskBeforePublishing.ts";

export function WhenToPublish() {
  const atOnce = useAtOnce();
  const choose = useChoosePublish();
  const { data: state, error } = usePublishState();
  const [asking, setAsking] = useState(false);
  const name = useId();
  return (
    <>
      <fieldset className="look">
        <legend className="small">When to publish</legend>
        <label className="check small">
          <input type="radio" name={name} checked={!atOnce} onChange={() => choose.mutate({ publish: "on-demand" })} />
          When I press Publish
        </label>
        {!atOnce && <AskFirst />}
        <label className="check small">
          <input
            type="radio"
            name={name}
            checked={atOnce}
            onChange={() => setAsking(true)}
            disabled={state === undefined}
          />
          At once
        </label>
      </fieldset>
      <ErrorText error={error ?? choose.error} />
      {asking && state !== undefined && (
        <ConfirmAtOnce
          state={state}
          onYes={() => {
            setAsking(false);
            choose.mutate({ publish: "at-once", confirm: true, shown: state.hash });
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}

/** Whether "Publish" asks first. Only for someone who presses it. */
function AskFirst() {
  const [askPublic, setAskPublic] = useAskBeforePublishing("public");
  const [askPrivate, setAskPrivate] = useAskBeforePublishing("private");
  return (
    <div className="under">
      <label className="check small">
        <input type="checkbox" checked={askPublic} onChange={(e) => setAskPublic(e.target.checked)} />
        Ask before publishing something public, and show what will be published.
      </label>
      <label className="check small">
        <input type="checkbox" checked={askPrivate} onChange={(e) => setAskPrivate(e.target.checked)} />
        Ask before publishing something private, and show what will be published.
      </label>
    </div>
  );
}

/** The one question of publishing at once. Yes is a yes to every publish after it, and to what waits now. */
function ConfirmAtOnce(props: { state: PublishState; onYes: () => void; onClose: () => void }) {
  const { state, onYes, onClose } = props;
  return (
    <Dialog title="Publish at once?" onClose={onClose}>
      <Stopping state={state} />
      {SECTIONS.map((s) => (
        <Unpublished key={s} section={s} state={sectionOf(state, s)} profile={hasProfile(state, s)}>
          <p className="warning">{WARNINGS[s]}</p>
        </Unpublished>
      ))}
      {state.changes.length > 0 && <p className="muted small">{INDEX_NOTE}</p>}
      {AT_ONCE_NOTES.map((note) => (
        <p key={note}>{note}</p>
      ))}
      <div className="row end">
        {/* It has the focus, so a second Enter chooses nothing. */}
        <button className="secondary" onClick={onClose} ref={(button) => button?.setAttribute("autofocus", "")}>
          Cancel
        </button>
        <button onClick={onYes} disabled={state.problems.length > 0}>
          Publish at once from now on
        </button>
      </div>
    </Dialog>
  );
}
