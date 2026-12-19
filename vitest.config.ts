/**
 * Runs the tests of the front end, which need a page. The tests in `test/`
 * need only Node, and run in its own runner. `npm test` runs both.
 */
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["app/web/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    // Testing Library looks for a global `afterEach`, to take the page down after each test.
    globals: true,
    mockReset: true,
    // A dot for each test, and each failure in full.
    reporters: ["dot"],
    // What a test prints shows only when it fails.
    silent: "passed-only",
  },
});
