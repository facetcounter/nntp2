# Component hooks

## Goal

Move the logic out of the components in `app/web/` into hooks, so that a
component is mostly markup and the logic can be tested alone. Nothing a user
can see changes.

"Components" in the [front-end skill](../../../.claude/skills/front-end/SKILL.md)
has the rule. [front-end-state](front-end-state.md) moved the largest
part, and `useConnectionLine` holds the fields of "Add connection". What is
left is in `Feed`, `Compose`, `Own` and `Respond` in `Feed.tsx`, in
`FindConnection.tsx`, and in `Images.tsx`.

## Design

### Which files to split

`Feed.tsx` has ten components in it and is split. A hook in a file of its own
does little good when the component that uses it is one of ten in another.

| File | What it holds |
|------|---------------|
| `Feed.tsx` | `Feed`, `Filtered` |
| `Thread.tsx` | `Thread`, `Item`, `Missing`, `Author` |
| `Own.tsx` | `Own`: "Edit" and "Remove" |
| `Respond.tsx` | `Respond`: the reactions and the reply box |
| `Compose.tsx` | `Compose` |

`Images.tsx`, `Connections.tsx` and `FindConnection.tsx` keep their
components.

### The hooks

| Hook | What it does |
|------|--------------|
| `useFeedActions` | The changes a thread can make, the notice and the error after one, and the heading that gets the focus after a removal |
| `useCompose` | The post being written, its images, whether it can be sent, and sending it |
| `useOwn` | Whether your item is shown, being edited or being removed, and the text of the edit |
| `useRespond` | The reply being written, and adding a reaction from the picker |
| `useFindConnection` | What was typed to find someone, the search, and who is chosen |
| `useMakeSmaller` | Making a chosen image smaller, and whether that failed |

1. Each hook has a file of its own, named for it, and is used by one
   component.
2. A hook that needs the focus gives out the refs, as `usePanelFocus` does.
3. `AddConnection` gets no more hooks. `useConnectionLine` has its logic, and
   what is left is one call.

### Plain functions

1. `itemKey.ts` has `everyVersion` and `versionOf`, which `Thread`, `Feed`
   and `useOwn` use.
2. `chosenImage.ts` has the type `ChosenImage` and `choose`, `shrink` and
   `toBase64`. They draw nothing in the page, and `queries.ts` then imports no
   component.

## Steps

1. Move the plain functions, and split `Feed.tsx`.
2. Make each hook, with its test beside it.
3. The documents.

## Tests

1. The tests of the components pass with no change but their imports. That
   shows that nothing a user can see changed.
2. Each hook has a test of what it returns, what it does when the server
   refuses, and what it does while a request runs, where it sends one.
3. Break each hook and see its test fail.

## Docs and skills

1. The front-end skill's "Not built yet" loses its line about this.
2. The web-platform skill names the file that the emoji picker is in.

## Done when

No component in the files above has more than some 25 lines of logic, every
hook has a test, and `npm run check` passes.

## Result

Built as planned: six hooks, each with a test beside it, `itemKey.ts` and
`chosenImage.ts`, and `Feed.tsx` split in five. `app/web/` is the only
code that changed.

1. The tests of the components passed with no change but their imports. After
   that, the tests of `choose` and `toBase64` moved from `Images.test.tsx` to
   `chosenImage.test.ts`, beside the code.
2. `app/web/testing.tsx` also has `feedActions`, `settle` and `jpeg`, which
   several tests use.
3. `Feed` still chooses which threads to show. That is two lines, and
   `involves` does the work.

The hooks were broken in 34 ways, one at a time, and the hook's own test
caught each. The app was then used in Chrome as a user with an empty
repository, for what jsdom cannot show: the focus after a reaction, a reply,
an edit and a removal, the emoji picker, and an image made smaller.
`npm run walkthrough` was not run, because it pushes to GitHub.
