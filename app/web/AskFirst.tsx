/** The questions that have "Don't show this again", and the boxes under "Preferences" that turn them back on. */
import { useState } from "react";
import { QUESTIONS, useAsks, type Question, type useAskFirst } from "./useAskFirst.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice } from "./ui/Choices.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { Hint } from "./ui/Hint.tsx";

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
      <Choice chosen={stop} onChange={setStop}>
        Don't show this again
      </Choice>
      {stop && <Hint>From then on you are not asked. You can turn this back on under "Preferences".</Hint>}
      <Actions>
        <Act onClick={props.cancel}>Cancel</Act>
        <Button onClick={() => props.go(stop)}>{props.yes}</Button>
      </Actions>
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
    <>
      {(Object.keys(QUESTIONS) as Question[]).map((about) => (
        <Asks key={about} about={about} />
      ))}
    </>
  );
}

function Asks({ about }: { about: Question }) {
  const [asks, setAsks] = useAsks(about);
  return (
    <Choice chosen={asks} onChange={setAsks}>
      {QUESTIONS[about].label}
    </Choice>
  );
}
