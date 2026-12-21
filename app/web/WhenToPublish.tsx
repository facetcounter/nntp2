/** Choosing when what you write is published: when you press "Publish", or at once. */
import { useId } from "react";
import { ConfirmAtOnce } from "./Publish.tsx";
import { usePublishState } from "./queries.ts";
import { useAskBeforePublishing } from "./useAskBeforePublishing.ts";
import { AT_ONCE_MEANS, useWhenToPublish } from "./useWhenToPublish.ts";
import { ErrorText } from "./ui/ErrorText.tsx";

export function WhenToPublish() {
  const when = useWhenToPublish();
  const { error } = usePublishState();
  const name = useId();
  const means = useId();
  return (
    <>
      <fieldset className="look">
        <legend className="small">When to publish</legend>
        <label className="check small">
          <input type="radio" name={name} checked={!when.atOnce} onChange={() => when.set(false)} />
          When I press Publish
        </label>
        {!when.atOnce && <AskFirst />}
        <label className="check small">
          <input
            type="radio"
            name={name}
            checked={when.atOnce}
            onChange={() => when.set(true)}
            disabled={!when.ready}
            aria-describedby={means}
          />
          At once
        </label>
        <p id={means} className="under muted small">
          {AT_ONCE_MEANS}
        </p>
      </fieldset>
      <ErrorText error={error ?? when.error} />
      {when.asking !== undefined && <ConfirmAtOnce state={when.asking} onYes={when.confirm} onClose={when.cancel} />}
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
