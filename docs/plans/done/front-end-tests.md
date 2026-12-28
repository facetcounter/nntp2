# Front end tests

## Goal

A hook or a component in `app/web/` can have a test beside it, and `npm
test` runs it. The hooks and components that exist are tested as the
[front-end skill](../../../.claude/skills/front-end/SKILL.md) says.

The hooks in `app/web/queries.ts`, from
[front-end-state](front-end-state.md), are the first things worth
testing.

## Design

1. Vitest runs the tests in `app/web/`, with `jsdom` and
   `@testing-library/react`. Node's own test runner cannot load a `.tsx`
   file, and Vitest reads them through the Vite the app already uses. The
   tests in `test/` stay on `node --test`: they test Node code and need no
   page.
2. `npm test` runs both: `node --test` and then `vitest run`. The settings
   are a `test` block in a `vitest.config.ts` at the root that includes
   only `app/web/**/*.test.{ts,tsx}`.
3. A test stands in for `app/web/api.ts` with `vi.mock`, and gives each
   test its own `QueryClient` through a helper in `app/web/testing.tsx`, so
   no test sees another's cache.
4. A test finds elements with Testing Library's `getByRole` and
   `getByLabelText`, and `getByTestId` only where the skill allows a
   `data-testid`.
5. The tests of `Markdown.ts`, `involves.ts`, `lastError.ts`, `fetches.ts`
   and `operations.ts` stay in `test/`. Each tests a `.ts` file with no page,
   and runs in the faster runner.

## Steps

1. Add `vitest`, `jsdom`, `@testing-library/react` and
   `@testing-library/user-event` as development dependencies. Write
   `vitest.config.ts` and `app/web/testing.tsx`. Change the `test` script.
   Leave the test files out of `app/web/tsconfig.json`'s build if they
   need types the app must not have.
2. Test `app/web/queries.ts`: each query hook returns what the API gave,
   each mutation puts its result in the cache and makes the other queries
   read again, and a refused request leaves the cache as it was and gives
   the error.
3. Test the other hooks: `usePage` gives the page the address names;
   `useConnectionFilter` adds, takes out and clears a connection;
   `useAskBeforePublishing` keeps its choice for one identity on one branch.
4. Test the plain functions that have no test: `parent` and `base` in
   `Profile.tsx`, `summary` in `Publish.tsx`, `shortKey` and
   `connectionName` in `names.ts`, `when` in `common.tsx`, and the checks on
   a chosen image in `Images.tsx`.
5. Test each screen for what its markup decides: `App` goes to the profile
   page at every `stage` before `ready`, and `Setup` shows the first step
   that is not done; `SyncBar` shows problems, disables "Publish" when there
   are any, and asks first unless the question is off; `ConnectionsBar`
   shows a warning beside its connection and strays by name only; `Feed`
   shows a placeholder for a missing post with its replies under it, and
   only the threads of the connections chosen; `Operations` shows what runs
   and how it came out.
6. Add a test with each hook that [component-hooks](component-hooks.md)
   makes, as part of that work.

## Tests

The tests are the work. Each rule under "The front end" in the
[app skill](../../../.claude/skills/app/SKILL.md) that a test in a page can
show has one.

## Docs and skills

1. The front-end skill's "Not built yet" loses its line about tests, and
   its "Tests and tools" names `app/web/testing.tsx`.
2. "Tests" in the app skill says where front end tests are.

## Done when

`npm test` runs both runners, every hook and plain function in `app/web/`
has a test, and `npm run check` passes.

## Result

Built as planned: `vitest.config.ts`, the helper `app/web/testing.tsx`, and
thirteen test files in `app/web/` with 138 tests. These parts differ from the
plan or add to it.

1. `npm test` names the tests Node runs, `test/**/*.test.ts`. With no names,
   `node --test` finds every `.test.ts` file, and would run those in
   `app/web/` too.
2. The `QueryClient` is made in `app/web/client.ts` and not in `main.tsx`, so
   the tests use the app's own settings. An error shows at once only because
   of them.
3. `choose` in `Images.tsx`, `parent` and `base` in `Profile.tsx` and
   `summary` in `Publish.tsx` are exported, for their tests.
4. Vitest's types bring no Node types with them, so `app/web/tsconfig.json`
   covers the tests and still refuses Node code in the app.
5. jsdom has no modal dialogs, and Vitest's `URL.createObjectURL` fails with
   this version of jsdom. `testing.tsx` stands in for both. What only a browser
   shows, such as where the focus goes, is not tested here.
6. No fault was found in the app.

The tests were checked by breaking the app in 35 ways, one at a time, such as
publishing only after a fetch, or sending a reply to no version. The tests
caught 34. The test of a read that started before a change looked too early
to see anything, and was fixed, so all 35 are caught.
