import { useState } from "react";
import type { Check, Troubleshooting } from "../types.ts";
import { usePanelFocus } from "./focus.ts";
import { useTroubleshoot } from "./queries.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { type Kind, Status } from "./ui/Status.tsx";

/**
 * A button that tests what fetching from `who` needs, and shows what it found
 * in its place. `who` is an address that is no connection yet: the page of
 * connections tests those that are.
 */
export function Troubleshoot({ who }: { who: string }) {
  const [open, setOpen] = useState(false);
  const { opener, box } = usePanelFocus<HTMLDivElement>(open);
  const test = useTroubleshoot();
  const start = () => test.mutate(who);
  if (!open) {
    return (
      <Act
        ref={opener}
        onClick={() => {
          setOpen(true);
          start();
        }}
      >
        Troubleshoot
      </Act>
    );
  }
  return (
    <div ref={box} role="group" aria-label="Troubleshooting" tabIndex={-1}>
      <div role="status">
        {test.isPending && <Meta>Testing what fetching needs. This can take a minute…</Meta>}
        {test.data !== undefined && <p>{verdict(test.data)}</p>}
      </div>
      <ErrorText error={test.error} />
      {test.data !== undefined && <Checks tested={test.data} />}
      <Actions>
        <Act onClick={() => setOpen(false)}>Close</Act>
        <Act
          aria-disabled={test.isPending}
          onClick={() => {
            if (!test.isPending) start();
          }}
        >
          Test again
        </Act>
      </Actions>
    </div>
  );
}

/** What a test looked at, one thing at a time, with what to do about each that is wrong. */
export function Checks({ tested, note = RESULTS.note }: { tested: Troubleshooting; note?: string }) {
  return (
    <>
      <Meta>Reading {tested.location}</Meta>
      <CheckList checks={tested.checks} note={note} />
    </>
  );
}

/** The list alone. The steps of connecting an account are one too. */
export function CheckList({ checks, note }: { checks: readonly Check[]; note?: string }) {
  return (
    <ul className="checks">
      {checks.map((c) => (
        <li key={c.name} data-testid="check">
          <Status kind={KINDS[c.result]}>
            <strong>{c.name}:</strong> {c.result === "note" ? note : RESULTS[c.result]}
            <Hint>{c.detail}</Hint>
            {c.fix !== undefined && <p>{c.fix}</p>}
          </Status>
        </li>
      ))}
    </ul>
  );
}

const KINDS: Readonly<Record<Check["result"], Kind>> = { ok: "done", note: "waits", problem: "failed" };
const RESULTS: Readonly<Record<Check["result"], string>> = {
  ok: "yes",
  note: "no, but fetching works without it",
  problem: "no",
};

/** Whether something that was tested stops a fetch. */
export const stopped = (tested: Troubleshooting): boolean => tested.checks.some((c) => c.result === "problem");

export const verdict = (tested: Troubleshooting): string =>
  stopped(tested)
    ? "Something stops a fetch. What to do is under the tests that failed."
    : "Nothing stops a fetch now.";
