/**
 * The error of whichever change ran last, so that an old error goes once
 * something newer works.
 */
export function lastError(
  changes: readonly { readonly submittedAt: number; readonly error: Error | null }[],
): Error | null {
  return changes.reduce((a, b) => (b.submittedAt > a.submittedAt ? b : a)).error;
}

/** What a set of changes has to say: when the last of them began, and its error or its notice. */
export interface Outcome {
  readonly submittedAt: number;
  readonly error: Error | null;
  readonly notice: string | undefined;
}

/** What `changes` have to say, with the notice that goes with them. */
export const outcomeOf = (
  changes: readonly { readonly submittedAt: number; readonly error: Error | null }[],
  notice: string | undefined,
): Outcome => ({
  submittedAt: Math.max(...changes.map((c) => c.submittedAt)),
  error: lastError(changes),
  notice,
});

/**
 * Of several sets of changes on one page, what the one that ran last has to
 * say, so that an old error or notice never hides or stands beside a newer one.
 */
export const lastOutcome = (...outcomes: readonly [Outcome, ...Outcome[]]): Outcome =>
  outcomes.reduce((a, b) => (b.submittedAt > a.submittedAt ? b : a));
