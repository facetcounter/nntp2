import { useRef, useState } from "react";
import { BadCode, type PlaceCode, readPlaceCode } from "../../src/placecode.ts";
import { moveFocus } from "./focus.ts";
import { useConnectSteps, useJoinPlace } from "./queries.ts";

/** What a question about a code says of its place. Has no part of the key in the code. */
export type Asked = Pick<PlaceCode, "address" | "by">;

/**
 * A code for a place that someone is pasting, and what becomes of it. It is
 * dropped as soon as it is sent or refused. A code for a place that `asksFor`
 * is true of waits for a yes first. `onDone` is called once nntp2 has it.
 */
export function useCode({ asksFor, onDone }: { asksFor?: (address: string) => boolean; onDone?: () => void } = {}) {
  const { join, isPending } = useJoinPlace();
  const [code, setCode] = useState("");
  const [error, setError] = useState<Error | null>(null);
  const [asking, setAsking] = useState<Asked>();
  const [started, setStarted] = useState(false);
  const steps = useConnectSteps(started, isPending);
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLInputElement>(null);

  const empty = () => {
    setCode("");
    // The button is off, now that there is nothing to send.
    moveFocus(form.current, box.current);
  };
  const refused = (e: unknown) => {
    setError(e instanceof Error ? e : new Error(String(e)));
    empty();
  };
  const send = async () => {
    setAsking(undefined);
    setStarted(true);
    try {
      await join(code.trim());
    } catch (e) {
      refused(e);
      return;
    }
    empty();
    onDone?.();
  };
  return {
    form,
    box,
    code,
    setCode,
    error,
    isPending,
    /** The steps that are done, once one was sent. */
    checks: started ? steps?.checks : undefined,
    /** The place to ask about. */
    asking,
    submit: () => {
      setError(null);
      // Those of the last try say nothing of this one.
      setStarted(false);
      try {
        const { address, by } = readPlaceCode(code);
        if (asksFor?.(address) === true) {
          setAsking({ address, ...(by === undefined ? {} : { by }) });
          return;
        }
      } catch (e) {
        if (!(e instanceof BadCode)) throw e;
        refused(e);
        return;
      }
      void send();
    },
    yes: () => void send(),
    /** The code stays in its box. */
    no: () => setAsking(undefined),
  };
}
