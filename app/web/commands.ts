/** The commands that only the page shows, for the shell that the server says it is for. */
import { base, inTurnLines, parent, shellWord, type Shell } from "../../src/shell.ts";

export { base, copyKey, parent } from "../../src/shell.ts";

const cd = (dir: string, shell: Shell): string => `cd ${shellWord(dir, shell)}`;

/** Clones the user's content repository to where nntp2 looks for it. */
export const cloneByHand = (meDir: string, shell: Shell): string =>
  inTurnLines([cd(parent(meDir, shell), shell), `git clone <git URL> ${shellWord(base(meDir, shell), shell)}`], shell);

/** Takes the profiles of `others` out of the content repository, signed as `author`. */
export function removeProfiles(
  meDir: string,
  others: readonly string[],
  author: { readonly name: string; readonly publicKey: string },
  shell: Shell,
): string {
  const as = `-c user.name=${author.name} -c user.email=${author.publicKey}@nntp2.invalid`;
  return inTurnLines(
    [cd(meDir, shell), `git rm -r ${others.join(" ")}`, `git ${as} commit -m "Remove other profiles"`, "git push"],
    shell,
  );
}
