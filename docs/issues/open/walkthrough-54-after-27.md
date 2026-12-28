# Scenario 54 fails in the whole walkthrough

Level: low
Confirmed: yes

## Where

`setUpAgain` in `scripts/walkthrough.ts`. Only the script is wrong. nntp2 does what
it should.

## What happens

Scenario 27 starts everyone's app again with a trial version of nntp2, whose
format is one version newer. What they sign from then on is in that format.
Scenario 54 then sets nntp2 up again for facetcounter-test, and `setUpAgain` starts
that second setup from the checkout, which cannot read the trial format. It
refuses with "your profile was written by a newer version of nntp2 than this
one", and the walkthrough stops there.

Scenario 54 came with #227. It was run by itself then, with no scenario 27 before
it.

## How to see it

1. Run `npm run walkthrough`. Scenario 54 passes its first check, and then waits for
   "back in a moment" in the feed until it fails.
2. The verbs show it without a browser, with a new key and repositories in a
   temporary folder. Publish a profile. Then change it and publish with a copy
   that `scripts/trial-format.ts` made. `repository init` with the same key and the
   code of the checkout is refused with those words. With the trial copy it works,
   and the post, the setting and the stopped group are there.

## What should happen

The second setup runs the trial version too, as `scripts/sim.sh --newer` does for
the others: `setUpAgain` runs `scripts/trial-format.ts` on an empty folder in
`temp`, and starts `app/server.ts` from there. The steps of 54 after the clone have
not been seen to pass in the browser after scenario 27.
