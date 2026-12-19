/**
 * The reporter `npm test` runs Node's tests with. It prints a dot for each
 * test and each failure in full, as Node's `dot` does, and then what each
 * file that failed printed. Without that, a file that cannot be loaded says
 * only "test failed", because its error is only in what it printed.
 */
import { dot, type TestEvent } from "node:test/reporters";

export default async function* reporter(source: AsyncIterable<TestEvent>): AsyncGenerator<string, void> {
  const printed = new Map<string, string>();
  const failed = new Set<string>();

  async function* watched(): AsyncGenerator<TestEvent, void> {
    for await (const event of source) {
      if (event.type === "test:stdout" || event.type === "test:stderr") {
        const { file, message } = event.data;
        printed.set(file, (printed.get(file) ?? "") + message);
      }
      if (event.type === "test:fail" && event.data.file !== undefined) failed.add(event.data.file);
      yield event;
    }
  }

  yield* { [Symbol.asyncIterator]: () => dot(watched()) };
  for (const file of failed) {
    const text = printed.get(file);
    if (text !== undefined) yield `\nPrinted by ${file}:\n\n${text}\n`;
  }
}
