# Settings through config

## Goal

Every setting that is not a secret can be found, and changed, in one place:
the port, where simulated users and experiments are kept, and where Chrome
is can be set in `config/local.json` as well as from the environment.

## Design

"Settings and secrets" in the
[structure skill](../../../.claude/skills/structure/SKILL.md) says why, and
"Configuration" in the [README](../../../README.md#configuration) lists the
settings.

1. `PORT` keeps its name. It is in the documents and in people's habits, and
   a new name would break both for nothing.
2. `scripts/sim.sh` still sets `PORT` for each server it starts, and the
   server reads it through `config`. The script takes its own settings from
   `src/config.ts`, so that it and the server cannot disagree.
3. The walkthrough has its own port setting, because its default is not the
   app's. `PORT` sets both.
4. These settings are functions in `src/config.ts`, not fields of `Config`.
   A bad `PORT` then stops only what uses it.
5. A relative `simulation.dir` or `experiments.dir` starts beside the main
   checkout, so that the defaults work from every worktree.

## Steps

1. `config/`: the defaults and the names in the environment.
2. `src/config.ts`: the functions.
3. `app/server.ts`, `scripts/experiment.ts`, `scripts/walkthrough.ts` and
   `scripts/sim.sh` use them.

## Tests

In `test/config.test.ts`:

1. Each setting has its default, and the environment overrides it.
2. A bad port is refused where it is used, and a command that does not use it
   still works.
3. `scripts/sim.sh` follows `config/local.json`, and refuses a bad port.

## Docs and skills

The README, "Configuration". The structure skill, "Settings and secrets",
which loses its list of what is not built.

## Done when

Nothing reads `PORT`, `NNTP2_SIM_DIR`, `NNTP2_EXPERIMENTS_DIR` or `CHROME`
from the environment except through `config`, and `npm run check` passes.

## Result

Built as planned, in the files under "Steps". Two things behave differently:

1. A relative path in `NNTP2_SIM_DIR` or `NNTP2_EXPERIMENTS_DIR` starts
   beside the main checkout, and one in `CHROME` at the root of the code
   repository. Each started at the current directory before.
2. An empty `PORT` means the default. It was an error before.
