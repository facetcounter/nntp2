# Lint and format

## Goal

`npm run check` fails on code that breaks a lint rule or is not formatted,
and `npm run format` formats everything. A person or an agent finds out
from a command, not from a review.

## Design

1. Prettier formats. Its settings go in `.prettierrc.json`: `printWidth`
   120, which the code already keeps to, and the defaults for the rest.
   `.prettierignore` lists `me/`, `connections/` and `node_modules/`. It
   formats TypeScript, CSS, JSON and HTML, and leaves Markdown alone: the
   documents are wrapped by hand.
2. ESLint lints, with one `eslint.config.js` for the whole repository:
   `typescript-eslint`'s recommended rules with type information
   everywhere, and for the React code in `app/web/` and `site/` also
   `eslint-plugin-react-hooks` and `eslint-plugin-jsx-a11y`, both at their
   recommended rules. One linter for all the code is simpler than a second
   set of rules for the front end, and `src/` gains from the same checks.
3. `eslint-config-prettier` turns off the lint rules that argue with the
   formatter.
4. Two rules that the [front-end skill](../../../.claude/skills/front-end/SKILL.md)
   states are enforced: no class that extends a React component, and no
   `dangerouslySetInnerHTML`, which the app skill forbids. Both use
   `no-restricted-syntax`.

## Steps

1. Add `prettier`, `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks`,
   `eslint-plugin-jsx-a11y` and `eslint-config-prettier` as development
   dependencies.
2. Write `.prettierrc.json` and `.prettierignore`. Run the formatter over
   the repository and commit that alone, so the commit shows nothing but
   formatting.
3. Write `eslint.config.js`. Fix what it finds. Where a finding in
   `app/web/` or `site/` is a missing label or role, fix it if it is one
   line, and leave the rest to [accessibility](accessibility.md)
   with the rule set to warn and a note of that in the stub.
4. Add scripts: `lint` runs `eslint .`, `format` runs `prettier --write .`,
   and `check` becomes format check, lint, typecheck, test, in that order,
   cheapest first.

## Tests

1. `npm run check` passes on the repository.
2. It fails after a line is indented wrongly, after a `useEffect` leaves
   out a dependency, and after an `img` loses its `alt`. Try each by hand
   and undo it.

## Docs and skills

1. The front-end skill's "Not built yet" loses its line about the linter.
2. The README's section on working on the code names `npm run lint` and
   `npm run format` beside `npm run check`.

## Done when

`npm run check` runs the formatter's check and the linter, and passes.

## Result

Built as planned, with these differences.

1. `typescript-eslint` needs TypeScript's JavaScript API, which version 7
   does not have. The package `typescript` is now an alias for
   `@typescript/typescript6`, and `@typescript/native` is an alias for
   version 7, which is where `tsc` comes from. The type check still uses
   version 7. When `typescript-eslint` supports it, one `typescript` is
   enough again.
2. `eslint-plugin-jsx-a11y` says it supports ESLint up to version 9. An
   entry under `overrides` in `package.json` lets it run with version 10.
   The trial with an `img` that has no `alt` shows that it does.
3. `react-hooks/exhaustive-deps` is an error. Recommended makes it a
   warning, which would not fail the check.
4. `no-floating-promises` allows `test` from `node:test`, which the runner
   waits for. Without that, it reported every test.
5. `Fallback` in `app/web/Markdown.ts` stays a class, with the rule turned
   off in that line. React catches a failed render only in a class.
6. No accessibility rule had to be set to warn: none found anything. The
   [accessibility](accessibility.md) stub says what they miss.

The linter's findings were fixed in `app/web/Images.tsx`, `site/Mix.tsx`,
`site/steps.ts`, `src/git.ts`, `src/item.ts`, `scripts/walkthrough.ts` and two
tests. The front ends built before and after formatting had the same
JavaScript and CSS, byte for byte.
