# Front end state

## Goal

The front end follows the [front-end skill](../../../.claude/skills/front-end/SKILL.md):
data from the API is held by TanStack Query and nowhere else. The user sees
the same app. What changes is that every part of the page catches up after
any change, with no component telling another to read again.

## Design

The rules are in the front-end skill. This is what the code breaks today.

| File | What it does | Rule |
|------|--------------|------|
| `App.tsx` | Reads `api.status` in `useEffect` and keeps it in `useState`. Passes `status` and `onChange` to `Ready`. | State 1, 8 |
| `App.tsx`, `Ready` | Counts `posted` and `fetched` to build the `revision` it gives `PublishBar` and `Feed`. | Components 5 |
| `Feed.tsx` | Reads `api.feed` in `useEffect` when `revision` changes, keeps it in `useState`, calls `onSaved`. | State 1, 8, Components 5 |
| `Connections.tsx` | Reads `api.connections` in `useEffect`, keeps it in `useState`, calls `onProfileChange` and `onFetched`. | State 1, 8, Components 5 |
| `Publish.tsx` | Reads `api.publishState` in `useEffect` when `revision` changes, keeps it in `useState`. | State 1, 8 |
| `useAction.ts` | Keeps `busy` and `error` by hand for every call. | State 5 |

Every component is already a function. The `useState` for drafts, open
panels, notices and "Copied" is right as it is, and so is the `useEffect`
in `Images.tsx`. No state needs Jotai, so it is not installed.

`app/web/queries.ts` holds:

1. The keys: `["status"]`, `["feed"]`, `["connections"]`, `["publish"]`.
2. `useStatus`, `useFeed`, `useConnections` and `usePublishState`, each a
   `useQuery` over the matching call in `app/web/api.ts`.
3. `useChange(key, call)`, a `useMutation` that puts what the route returns
   in the cache under `key` and invalidates every other query. Each `POST`
   in `api.ts` gets a hook made from it, such as `usePost` and `useConnect`.

The `QueryClient` is made in `main.tsx` with `retry: false` for queries.
The server is on the same machine, so an error is a real one, and trying
again only delays showing it. Refetching when the window gets focus stays
on: the command-line tool can change the disk while the app is open.

A screen disables its buttons while any of its own mutations runs. `Feed`
gives its mutations one mutation key and counts them with `useIsMutating`,
so one reply in flight still disables the other buttons, as now.

## Steps

1. Add `@tanstack/react-query`. Make the `QueryClient` in `main.tsx` and
   wrap `App` in `QueryClientProvider`.
2. Write `app/web/queries.ts`.
3. `Publish.tsx`: use `usePublishState` and a publish mutation. Remove the
   `revision` prop.
4. `Connections.tsx`: use `useConnections` and mutations for connect,
   refresh and disconnect. Remove `onProfileChange` and `onFetched`.
5. `Feed.tsx`: use `useFeed` and mutations for post, reply, react, unreact,
   edit and remove. Remove `revision` and `onSaved`.
6. `App.tsx`: use `useStatus` and mutations for init, keygen and profile.
   "Check again" refetches the status query. `Ready` reads the status
   itself and loses `onChange`, `posted` and `fetched`.
7. Delete `app/web/useAction.ts`.
8. Remove the first line under "Not built yet" in the front-end skill.

## Tests

The front end has no tests of its own. `npm run check` type-checks it. By
hand, with `npm start`, each of these shows without a reload:

1. A new post appears in the feed, and the publish bar counts it.
2. Adding and removing a connection changes the publish bar and the feed.
3. "Fetch all" brings a connection's new post into the feed.
4. Editing the profile changes the handle on your own posts.
5. A post made with `nntp2` on the command line appears when the window
   gets focus again.
6. A refused request, such as a connection line with a bad key, shows its
   error beside the form and leaves the rest of the page as it was.

`npm run walkthrough` covers 1 to 4 across several users. It publishes to a
branch on GitHub, so ask the user before running it.

## Docs and skills

1. The front-end skill's "Not built yet" loses its line about TanStack Query.
2. The README's file list under "Implementation plan" gets no new line:
   it lists `app/web/` as one entry.

## Done when

No file in `app/web/` calls `api.` outside `queries.ts`, none has a
`revision` prop, `useAction.ts` is gone, the six checks above pass, and
`npm run check` passes.

## Result

Built as planned, on the branch `app-layout`, together with
[app-layout](app-layout.md), which changes the same files.

1. `app/web/queries.ts` has the keys, the queries and the changes.
   `useAction.ts` is gone, and no component tells another to read again.
2. `networkMode: "always"` is set in `main.tsx`, which the plan does not
   mention. Without it TanStack Query holds every request while the machine
   is offline, and the server is on the same machine.
3. A change cancels a read of the same key that is still running, so that
   the read cannot put the old state back.
4. `usePost` takes the chosen files and turns them into base64 itself, so a
   file that cannot be read shows as the error of the post.
5. `Feed` has five changes and one place for an error. `lastError` in
   `app/web/lastError.ts` picks the one that ran last.
6. Checks 1 to 4 and 6 are covered by `npm run walkthrough`.
