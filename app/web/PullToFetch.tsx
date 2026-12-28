/** Fetching when the user pulls the page down at its top, the question before it, and the choice under "Settings". */
import { useState } from "react";
import { flushSync } from "react-dom";
import { moveFocusToTop } from "./focus.ts";
import { useConnectionsBusy, useFetchAll } from "./queries.ts";
import { usePull } from "./usePull.ts";
import { type OnPull, useOnPull } from "./useOnPull.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice, Choices } from "./ui/Choices.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { Hint } from "./ui/Hint.tsx";

/** Draws nothing until a pull asks. "Fetch" does the same, so nobody needs the gesture. */
export function PullToFetch() {
  const fetchAll = useFetchAll();
  const busy = useConnectionsBusy();
  const [onPull, keep] = useOnPull();
  const [asking, setAsking] = useState(false);
  usePull(() => (onPull === "fetch" ? fetchAll.mutate() : setAsking(true)), busy || onPull === "nothing");
  if (!asking) return null;
  return (
    <Asking
      onAnswer={(fetch, stop) => {
        if (stop) keep(fetch ? "fetch" : "nothing");
        // A pull leaves the focus nowhere, so there is nothing that the question gives it back to.
        flushSync(() => setAsking(false));
        moveFocusToTop(null);
        if (fetch) fetchAll.mutate();
      }}
      onClose={() => setAsking(false)}
    />
  );
}

/** Not `AskFirst`, which keeps only a yes. Closing it with Escape is no answer, so nothing is kept. */
function Asking(props: { onAnswer: (fetch: boolean, stop: boolean) => void; onClose: () => void }) {
  const [stop, setStop] = useState(false);
  return (
    <Dialog title="Fetch from your connections?" onClose={props.onClose}>
      <p>
        You pulled the page down at its top. That can do the same as "Fetch": get what your connections published since
        the last time. It publishes nothing of yours.
      </p>
      <Choice chosen={stop} onChange={setStop}>
        Don't show this again
      </Choice>
      {stop && (
        <Hint>
          From then on a pull does what you answer now, and you are not asked. You can change this under "Settings".
        </Hint>
      )}
      <Actions>
        <Act onClick={() => props.onAnswer(false, stop)}>No</Act>
        <Button onClick={() => props.onAnswer(true, stop)}>Yes, fetch</Button>
      </Actions>
    </Dialog>
  );
}

const CHOICES: readonly (readonly [OnPull, string])[] = [
  ["ask", "Ask each time"],
  ["fetch", "Fetch"],
  ["nothing", "Do nothing"],
];

/** Under "Settings": what a pull does. */
export function WhenPulled() {
  const [onPull, keep] = useOnPull();
  return (
    <Choices legend="When you pull the page down at its top" one>
      {CHOICES.map(([choice, words]) => (
        <Choice key={choice} chosen={onPull === choice} onChange={() => keep(choice)}>
          {words}
        </Choice>
      ))}
    </Choices>
  );
}
