# Cryptography reviews

One line for each record of a cryptography review, the newest first. The
[crypto-review-record skill](../../../.claude/skills/crypto-review-record/SKILL.md)
says what a record holds and how to find what no review has covered.

| Date | Subject | Commit | Files read | Findings |
| ---- | ------- | ------ | ---------- | -------- |
| 2026-12-28 | [Private posts, first pass](2026-12-28-private-posts-first-pass.md) | `b56e9dfd76c54b0b1fe0641dc011783c6323bb8c` | Whole: `src/seal.ts`, `src/private.ts`, `src/keys.ts`. In part: `src/ref.ts`, `src/signed.ts`, `src/item.ts`, `src/tree.ts`, `src/copies.ts`, `src/privacy.ts`, `src/profile.ts`, `src/own/upgrade.ts` | 14 low, 4 notes: 12 fixed, 1 fixed in part, 5 open |
| 2026-12-27 | [Pull request #227, settings in the private memory](2026-12-27-private-memory-app-227.md) | `6bf6862...b1aa2f4` | `src/own/memory.ts`, `src/memory.ts`, `src/verbs/memory.ts`, `src/seal.ts`, `src/signed.ts`, `src/cli.ts`, `app/web/` | 1 high, 1 medium, 2 low: fixed |
| 2026-12-27 | [Pull request #224, the private memory](2026-12-27-private-memory-224.md) | `1462a39...a5222ef` | `src/seal.ts`, `src/memory.ts`, `src/own/memory.ts`, `src/signed.ts`, `src/cli.ts`, `src/own/publish.ts`, `src/own/upload.ts`, `src/own/repository.ts`, `src/connections.ts`, `src/brought.ts` | 2 high, 5 low: 6 fixed, 1 turned down |
| 2026-12-27 | [Pull request #202, private images, round 2](2026-12-27-private-images-202-round-2.md) | the fix on `b804bde` | `src/seal.ts`, `test/sealedfile.test.ts` | 2 low: fixed |
| 2026-12-27 | [Pull request #202, private images, round 1](2026-12-27-private-images-202.md) | `be47f18`, `b804bde` | `src/seal.ts`, `src/item.ts`, `src/trustmark.ts`, `src/image.ts`, `src/own/scale.ts`, `src/own/items.ts`, `src/ballot.ts`, `app/api.ts` | 1 medium, 4 low: fixed |
| 2026-12-27 | [The plan `private-memory`](2026-12-27-private-memory-plan.md) | `bf4fb48` | the plan, `src/private.ts`, `src/seal.ts` | 1 high, 5 medium, 7 low: 12 fixed, 1 turned down |
| 2026-12-17 | [Trials of the skill](2026-12-17-skill-trials.md) | not kept | `src/seal.ts`, `src/keys.ts`, `src/signed.ts` | Untested checks: fixed |
