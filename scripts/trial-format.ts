/**
 * Makes a copy of this checkout whose format is one version newer, to try an
 * upgrade with: `node scripts/trial-format.ts <empty directory>`. What it
 * signs cannot be read by any nntp2 that people have, so run it only on a
 * branch that will be deleted, as `npm run sim -- --branch <name> --newer
 * <user>` does.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const [dir, ...extra] = process.argv.slice(2);
if (dir === undefined || extra.length > 0 || fs.readdirSync(dir).length > 0) {
  console.error("usage: node scripts/trial-format.ts <empty directory>");
  process.exit(2);
}

for (const name of ["app", "src", "config", "package.json"]) {
  fs.cpSync(path.join(root, name), path.join(dir, name), { recursive: true });
}
fs.symlinkSync(path.join(root, "node_modules"), path.join(dir, "node_modules"));
// A link, also when there is no `.env` yet: a secret stays in one place, and a
// sign-in that the trial keeps is still there when the copy is deleted.
fs.symlinkSync(path.join(root, ".env"), path.join(dir, ".env"));

const changesets = path.join(dir, "src/changesets");
fs.renameSync(path.join(changesets, "index.ts"), path.join(changesets, "released.ts"));
fs.copyFileSync(path.join(root, "scripts/trial-changeset.ts"), path.join(changesets, "trial.ts"));
fs.writeFileSync(
  path.join(changesets, "index.ts"),
  `import { CHANGESETS as released } from "./released.ts";
import { trial } from "./trial.ts";
export const CHANGESETS = [...released, trial];
`,
);
