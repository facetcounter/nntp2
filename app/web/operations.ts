/**
 * What the app is doing and what came of it: the last few changes the user
 * asked for. The mutation cache reports each one here.
 */
import { MutationCache } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

/** A link to a page of the app, with its words. */
export interface Help {
  readonly href: string;
  readonly text: string;
}

/** What to say about one kind of change while it runs and after. */
export interface Words<Result> {
  readonly doing: string;
  readonly failed: string;
  readonly done: string | ((result: Result) => string);
  /** Where the user can find out why it failed. */
  readonly help?: Help;
  /** Those with the same one take each other's place in the list once they are over, so that they push nothing else off it. */
  readonly one?: string;
  /** Whether it worked only in part, which shows as a warning. */
  readonly partly?: (result: Result) => boolean;
  /** With this, a result that shows as a warning stays in the list until the next result of a change with it. */
  readonly stays?: true;
}

/** What to say about a change that the user did not ask for: nothing, unless it fails. */
export interface Quiet {
  readonly quiet: true;
  readonly failed: string;
}

export interface Operation {
  readonly id: number;
  readonly state: "running" | "done" | "partly" | "failed";
  readonly text: string;
  /** Why it failed. */
  readonly detail?: string;
  /** Where to find out more about why it failed. */
  readonly help?: Help;
  /** What `Words` says about whose place it takes. */
  readonly one?: string;
  /** As in `Words`. */
  readonly stays?: true;
  /** When it started, and once it is over, when it ended. */
  readonly at: number;
}

const KEPT = 3;

/** The list with `next` in it, in place of any result with the same `one`: what is running first, then the latest result. Only results are dropped, and not the latest warning that `stays`. */
export function withOperation(list: readonly Operation[], next: Operation): readonly Operation[] {
  const all = [next, ...list.filter((o) => o.id !== next.id && !replaces(next, o))];
  const running = all.filter((o) => o.state === "running");
  const over = all.filter((o) => o.state !== "running");
  const room = Math.max(0, KEPT - running.length);
  // One that failed saved nothing, so what the warning is about still holds.
  const last = over.find((o) => o.stays && o.state !== "failed");
  return [...running, ...over.filter((o, i) => i < room || (o === last && o.state === "partly"))];
}

const replaces = (next: Operation, old: Operation) =>
  next.one !== undefined && next.one === old.one && old.state !== "running";

let operations: readonly Operation[] = [];
const listeners = new Set<() => void>();
function report(next: Operation): void {
  operations = withOperation(operations, next);
  for (const changed of listeners) changed();
}

const wordsOf = (mutation: { meta: Record<string, unknown> | undefined }) => mutation.meta as unknown as Words<unknown>;

const isQuiet = (mutation: { meta: Record<string, unknown> | undefined }) => mutation.meta?.["quiet"] === true;

/** The cache to make the `QueryClient` with. */
export const mutationCache = new MutationCache({
  onMutate: (_input, mutation) => {
    if (isQuiet(mutation)) return;
    const { doing, one } = wordsOf(mutation);
    report({ id: mutation.mutationId, state: "running", text: doing, ...(one && { one }), at: Date.now() });
  },
  onSuccess: (result, _input, _context, mutation) => {
    if (isQuiet(mutation)) return;
    const { done, partly, one, stays } = wordsOf(mutation);
    report({
      id: mutation.mutationId,
      state: partly?.(result) ? "partly" : "done",
      text: typeof done === "string" ? done : done(result),
      ...(one && { one }),
      ...(stays && { stays }),
      at: Date.now(),
    });
  },
  onError: (error, _input, _context, mutation) => {
    const { failed, help, one } = wordsOf(mutation);
    report({
      id: mutation.mutationId,
      state: "failed",
      text: failed,
      detail: error.message,
      ...(one && { one }),
      ...(help === undefined ? {} : { help }),
      at: Date.now(),
    });
  },
});

export function useOperations(): readonly Operation[] {
  return useSyncExternalStore(
    (changed) => {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    () => operations,
  );
}
