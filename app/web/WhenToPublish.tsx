/** Choosing when what you write is published: when you press "Publish", or at once. */
import { inWords, LONG, SHORT } from "./fetchTimer.ts";
import { ConfirmAtOnce } from "./Publish.tsx";
import { usePublishState } from "./queries.ts";
import { useAskBeforePublishing } from "./useAskBeforePublishing.ts";
import { useFetchIntervals } from "./useFetchIntervals.ts";
import { AT_ONCE_MEANS, useWhenToPublish } from "./useWhenToPublish.ts";
import { Choice, Choices } from "./ui/Choices.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";

export function WhenToPublish() {
  const when = useWhenToPublish();
  const { error } = usePublishState();
  return (
    <>
      <Choices legend="When to publish" one>
        <Choice chosen={!when.atOnce} onChange={() => when.set(false)}>
          When I press Publish
        </Choice>
        <Choice chosen={when.atOnce} disabled={!when.ready} note={AT_ONCE_MEANS} onChange={() => when.set(true)}>
          At once
        </Choice>
      </Choices>
      {when.atOnce ? <FetchIntervals /> : <AskFirst />}
      <ErrorText error={error ?? when.error} />
      {when.asking !== undefined && <ConfirmAtOnce state={when.asking} onYes={when.confirm} onClose={when.cancel} />}
    </>
  );
}

const NEVER_MEANS = 'The app then fetches only when you press "Fetch", and after it publishes something of yours.';

/** Whether and how often the app fetches by itself. Only with "At once", which is what has it do so. */
function FetchIntervals() {
  const { short, long, never, setShort, setLong, setNever } = useFetchIntervals();
  return (
    <>
      <Choice chosen={never} note={NEVER_MEANS} onChange={setNever}>
        Never fetch on a timer
      </Choice>
      {!never && (
        <>
          <Choices legend="While you use the app, fetch every" one>
            {SHORT.map((minutes) => (
              <Choice key={minutes} chosen={short === minutes} onChange={() => setShort(minutes)}>
                {inWords(minutes)}
              </Choice>
            ))}
          </Choices>
          <Choices legend="When you have not touched it for that long, fetch every" one>
            {LONG.map((minutes) => (
              <Choice key={minutes} chosen={long === minutes} onChange={() => setLong(minutes)}>
                {inWords(minutes)}
              </Choice>
            ))}
          </Choices>
        </>
      )}
    </>
  );
}

/** Whether "Publish" asks first. Only for someone who presses it. */
function AskFirst() {
  const [askPublic, setAskPublic] = useAskBeforePublishing("public");
  const [askPrivate, setAskPrivate] = useAskBeforePublishing("private");
  return (
    <Choices legend="Before a publish">
      <Choice chosen={askPublic} onChange={setAskPublic}>
        Ask before publishing something public, and show what will be published.
      </Choice>
      <Choice chosen={askPrivate} onChange={setAskPrivate}>
        Ask before publishing something private, and show what will be published.
      </Choice>
    </Choices>
  );
}
