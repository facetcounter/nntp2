# A log of each walkthrough run

## Goal

Each run of `npm run walkthrough` saves a log of its scenarios: how long each
took, which checks passed, and where the time went, in publishing, fetching or
the rest of the app. At the end it prints the slowest scenarios, so two runs
can be compared and a slow step can be found.

## Design

### Why

Nobody knows how long the walkthrough takes, or why. It waits for the app
nearly all the time: it polls every 80 ms, and has two fixed pauses, of 0.5 and
1.1 seconds. The app spends that time in pushes and fetches to GitHub, which
cannot be made faster here, and in its own git calls, which
the plan fewer-git-calls makes fewer. Only a log of real runs says
how the two compare.

### Scenarios in the script

The scenarios run inline, inside `firstScenarios`, `laterScenarios`,
`messageScenarios` and `atOnceScenario`, with no mark where each starts.

1. A call `scenario(4, "Brian replies to the post")` starts each one. The
   number and the title are those of its heading in `docs/walkthrough.md`.
2. A scenario ends where the next one starts, or where the run ends: by
   passing, by failing, or when the user stops it.
3. A check fails when the log names a scenario that is not a heading in the
   document, or with another title. That check is the first thing the script
   does, before Chrome starts.

### What is recorded

For each scenario:

1. Its number, its title, and its seconds, to a tenth.
2. How many checks passed and how many failed, with the text of each that
   failed.
3. Each call the pages made to the app: who made it, its route, and its
   seconds. The browser times every request. A `PerformanceObserver` in each
   page, installed when the page opens, collects them in a list that the
   script reads and empties at the end of each scenario. `fetchAll` clears the
   browser's own list of timings, and that list holds at most 250, so the
   observer is the one place that sees every call.
4. Those calls added up by route, slowest first.

For the run:

1. When it started, the branch and commit of the checkout, and whether it was
   `--smoke`.
2. Its total seconds, and whether it passed.
3. Seconds before the first scenario: starting the app with
   `scripts/sim.sh --branch` and Chrome. Seconds after the last one: the
   reset of the branch.

### Where the log goes

1. One JSON file for each run, `walkthrough-runs/<started>.json`, where
   `<started>` is the time it started, in UTC, as `20261217T091500Z`. One run
   never writes over another.
2. `walkthrough-runs/` is in the checkout by default, and in `.gitignore`.
3. The setting `walkthrough.log`, with the variable `NNTP2_WALKTHROUGH_LOG`,
   puts it in another folder, such as one shared by every worktree, whose runs
   would otherwise go when the worktree is removed. A `~` in it is the home
   folder, and a relative path is from the checkout, as for the other
   settings.
4. The file is written when the run ends, however it ends, and also after each
   scenario, so a run that is killed leaves what it had.
5. It holds no secret and no content: the text of a failed check, routes and
   numbers.

### What is printed

At the end, after "Every scenario passed." or the failures:

```
Log: walkthrough-runs/20261217T091500Z.json
Slowest: 12. Phil adds a second picture (48.2 s), 3. Brian connects (31.0 s), ...
Calls: repository/publish 212.4 s, connection/pull 140.9 s, the rest 96.3 s
```

The five slowest scenarios, and the time in calls to publish, to fetch, and to
everything else.

## Steps

1. The check of scenarios against `docs/walkthrough.md`, and `scenario()` at the
   start of each.
2. The time and the checks of each scenario, and the file.
3. The observer in each page, and the calls in the log.
4. What is printed at the end.
5. The setting `walkthrough.log`.
6. The documents.

## Tests

The walkthrough has no tests of its own, and needs GitHub. What can be tested
without it is in functions of their own, in a file that does not start Chrome.

1. **The headings:** reading `docs/walkthrough.md` gives each number and title.
   A scenario that is not there, or has another title, is refused by name.
2. **The log:** from a list of scenarios, checks and calls, the file has each
   scenario's seconds, its checks, and its calls added up by route. Two runs
   in one second get two files.
3. **The summary:** the five slowest, in order, and the three totals.
4. **The setting:** the default folder, a path with `~`, a relative path, and
   the variable over the setting.
5. **A real run**, by the user: `npm run smoke` writes a log with scenarios 2
   and 3, and the calls of each.

## Docs and skills

1. README: the walkthrough's section says where the log is, and the table of
   settings gets `walkthrough.log`.
2. `docs/walkthrough.md`: that each heading is the name of a scenario in the
   log, and has to keep its number and title in the script too.
3. The app skill, where it says how to change the walkthrough: add
   `scenario()` with every new scenario.

## Done when

`npm run smoke` writes a log and prints its summary, the tests above pass, and
`npm run check` passes.

## Result

Built as planned. `scripts/walkthrough-log.ts` holds what can be tested
without Chrome: reading the headings, checking the scenarios against them, the
record of a run, the file and the summary. `scripts/walkthrough.ts` starts each
scenario with `await scenario(number, title)`, from 1 to 38. 35 is left out.
Its own `check()` also counts into the log, and each page keeps its calls in
an observer that `Page.addScriptToEvaluateOnNewDocument` installs. The setting
is `walkthroughLogDir` in `src/config.ts`. Tests are in
`test/walkthroughlog.test.ts` and `test/config.test.ts`. The README,
`docs/walkthrough.md`, the app skill and `.gitignore` changed with it.

Differences from the plan:

1. The check before Chrome starts reads `scenario()` from the script's own
   source, since nothing has run yet. It also refuses a numbered heading with
   no `scenario()`, and a scenario named twice, so that a new scenario cannot
   be logged as part of the one before it. A heading whose section says "Only
   by hand", as 35 does, needs none. A test runs the same check on the real
   files, so `npm test` catches a missing `scenario()` too.
2. Scenario 1 has a `scenario()`: the script checks that it is done.
3. A page loses the observer's list when it goes to another page or reloads,
   in `restart` and in scenario 23. `Page.go` and that reload take the list
   first.
4. The record has `result`, which is "running" until the run ends, then
   "passed", "failed" or "stopped", in place of whether it passed. A check
   outside every scenario, such as the errors in the pages at the end,
   counts for the whole run.
5. "Calls" totals `repository/publish`, `connection/pull`, and every other
   route. The pages make calls at the same time, so the totals can be more
   than the run's seconds. In the first smoke run, the rest was 75 s against
   42 s of scenarios, most of it `repository/changes`, `feed/show` and
   `identity/show`, which run together after every change.
