import { useState } from "react";
import type { ConnectionView } from "../types.ts";
import { type ConnectionTest, useConnectionTests, useTroubleshoot } from "./queries.ts";
import { stopped } from "./Troubleshoot.tsx";
import { useLatest } from "./useLatest.ts";

/** Tests the connections in `list`, one or all, and says how each came out and whether its checks show. */
export function useTests(list: readonly ConnectionView[]) {
  const { mutateAsync } = useTroubleshoot();
  const tests = useConnectionTests();
  const [testingAll, setTestingAll] = useState(false);
  /** Whether the checks of a connection show, by its public key, once the user has said so. */
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(new Map());
  const latest = useLatest(list);

  /** The last test of a connection. One of an address that it no longer has says nothing about it. */
  const last = ({ connection }: ConnectionView): ConnectionTest | undefined => {
    const test = tests.findLast((t) => t.who === connection.publicKey);
    return test?.result !== undefined && test.result.location !== connection.location ? undefined : test;
  };
  const isRunning = (test: ConnectionTest | undefined) =>
    test !== undefined && test.result === undefined && test.error === null;
  const choose = (publicKey: string, open: boolean) => setChosen((now) => new Map(now).set(publicKey, open));
  // The error is in the result of the test, which the page shows.
  const run = (publicKey: string) => mutateAsync(publicKey).catch(() => undefined);

  return {
    /** Whether a test is running, when no other may start. */
    busy: testingAll || list.some((c) => isRunning(last(c))),
    /** What to show of one connection. What is wrong shows until the user closes it. */
    of(c: ConnectionView) {
      const test = last(c);
      const result = test?.result;
      return {
        running: isRunning(test),
        result,
        error: test?.error ?? null,
        open: chosen.get(c.connection.publicKey) ?? (result !== undefined && stopped(result)),
      };
    },
    /** Shows the checks of a connection, or closes them. */
    show: choose,
    /** Tests one, and shows its checks. */
    async test(publicKey: string) {
      choose(publicKey, true);
      await run(publicKey);
    },
    /** Tests them all in turn, so that a long list does not open many connections to one host at once. */
    async testAll() {
      setTestingAll(true);
      setChosen(new Map());
      for (const { connection } of list) {
        // One can be removed while those before it are tested.
        const there = latest.current.some((c) => c.connection.publicKey === connection.publicKey);
        if (there) await run(connection.publicKey);
      }
      setTestingAll(false);
    },
  };
}
