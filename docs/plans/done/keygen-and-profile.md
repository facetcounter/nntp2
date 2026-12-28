# keygen and profile

## Goal

A user can create an identity and a signed profile in their content
repository from the command line, and simulated users can do the same in
their own workspaces.

## Design

The commands are under "Implementation plan" in the [README](../../../README.md),
and the workspaces under "Simulating several users".

## Result

1. `src/cli.ts` has `keygen` and `profile`. `src/store.ts` holds the key
   file and own-profile code, and `src/git.ts` asks git whether the key file
   is ignored or tracked.
2. `writeProfile` and `readProfile` in `src/profile.ts` carry unknown
   headers as `others`, so rewriting a profile keeps what a newer tool
   wrote.
3. `test/cli.test.ts` runs the command against fresh git repositories.
4. The three users facetcounter, brianKantor and philLapsley have keys and
   profiles on this machine, the last two under `~/work/nntp2-sim/`.
   Nothing is committed or pushed in their content repositories.
5. This plan was written after the work, so it has no steps section.
