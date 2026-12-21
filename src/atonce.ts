/**
 * Does `work` for each of `all`, `most` at a time. After one fails, starts no
 * more, waits for those that run, and throws what the first gave.
 */
export async function atOnce<T>(most: number, all: Iterable<T>, work: (one: T) => Promise<void>): Promise<void> {
  const left = all[Symbol.iterator]();
  let failure: { readonly why: unknown } | undefined;
  const next = async () => {
    while (failure === undefined) {
      const one = left.next();
      if (one.done === true) return;
      try {
        await work(one.value);
      } catch (why) {
        failure ??= { why };
      }
    }
  };
  await Promise.all(Array.from({ length: most }, next));
  if (failure !== undefined) throw failure.why;
}
