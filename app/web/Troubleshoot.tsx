import { useState } from "react";
import type { Check, Troubleshooting } from "../types.ts";
import { usePanelFocus } from "./focus.ts";
import { useTroubleshoot } from "./queries.ts";
import { ErrorText } from "./ui/ErrorText.tsx";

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
      <button
        ref={opener}
        type="button"
        className="link small"
        onClick={() => {
          setOpen(true);
          start();
        }}
      >
        Troubleshoot
      </button>
    );
  }
  return (
    <div ref={box} className="troubleshooting" role="group" aria-label="Troubleshooting" tabIndex={-1}>
      <div role="status">
        {test.isPending && <p className="muted small">Testing what fetching needs. This can take a minute…</p>}
        {test.data !== undefined && <p>{verdict(test.data)}</p>}
      </div>
      <ErrorText error={test.error} />
      {test.data !== undefined && <Checks tested={test.data} />}
      <div className="row">
        <button type="button" className="secondary small" onClick={() => setOpen(false)}>
          Close
        </button>
        <button
          type="button"
          className="small"
          aria-disabled={test.isPending}
          onClick={() => {
            if (!test.isPending) start();
          }}
        >
          Test again
        </button>
      </div>
    </div>
  );
}

/** What a test looked at, one thing at a time, with what to do about each that is wrong. */
export function Checks({ tested }: { tested: Troubleshooting }) {
  return (
    <>
      <p className="small">
        Reading <code>{tested.location}</code>
      </p>
      <ul className="checks small">
        {tested.checks.map((c) => (
          <li key={c.name} className={c.result} data-testid="check">
            <strong>{c.name}:</strong> {RESULTS[c.result]}
            <p className="muted">{c.detail}</p>
            {c.fix !== undefined && <p>{c.fix}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}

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
