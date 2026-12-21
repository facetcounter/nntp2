/** The questions that have "Don't show this again", and the boxes under "Preferences" that turn them back on. */
import { useState } from "react";
import { QUESTIONS, useAsks, type Question, type useAskFirst } from "./useAskFirst.ts";
import { Dialog } from "./ui/Dialog.tsx";

/**
 * A question before something is done, with what it means as `children`.
 * `yes` is the words of the button that does it.
 */
export function AskFirst(props: {
  title: string;
  yes: string;
  asked: ReturnType<typeof useAskFirst>;
  children: React.ReactNode;
}) {
  const { asking, go, cancel } = props.asked;
  if (!asking) return null;
  return (
    <Asking title={props.title} yes={props.yes} go={go} cancel={cancel}>
      {props.children}
    </Asking>
  );
}

/** Apart, so that the box is empty each time the question opens. */
function Asking(props: {
  title: string;
  yes: string;
  go: (stop: boolean) => void;
  cancel: () => void;
  children: React.ReactNode;
}) {
  const [stop, setStop] = useState(false);
  return (
    <Dialog title={props.title} onClose={props.cancel}>
      {props.children}
      <label className="check small">
        <input type="checkbox" checked={stop} onChange={(e) => setStop(e.target.checked)} />
        Don't show this again
      </label>
      {stop && (
        <p className="muted small">From then on you are not asked. You can turn this back on under "Preferences".</p>
      )}
      <div className="row end">
        <button type="button" className="secondary" onClick={props.cancel}>
          Cancel
        </button>
        <button type="button" onClick={() => props.go(stop)}>
          {props.yes}
        </button>
      </div>
    </Dialog>
  );
}

/** Says whom reading a ghost's repository tells, before it is read. */
export function TellHost({ asked }: { asked: ReturnType<typeof useAskFirst> }) {
  return (
    <AskFirst title="Read people you do not follow?" yes="Read them" asked={asked}>
      <p>
        This reads public repositories of people you do not follow. Whoever hosts one, such as GitHub, can see that
        someone at your address read it, as when you fetch a connection.
      </p>
    </AskFirst>
  );
}

/** Under "Preferences": a box for each question, which turns it on and off. */
export function Questions() {
  return (
    <div className="questions">
      {(Object.keys(QUESTIONS) as Question[]).map((about) => (
        <Asks key={about} about={about} />
      ))}
    </div>
  );
}

function Asks({ about }: { about: Question }) {
  const [asks, setAsks] = useAsks(about);
  return (
    <label className="check small">
      <input type="checkbox" checked={asks} onChange={(e) => setAsks(e.target.checked)} />
      {QUESTIONS[about].label}
    </label>
  );
}
