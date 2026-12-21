/** The commands that only the page shows, for the shell that the server says it is for. */
import { shellWord, type Shell } from "../../src/shell.ts";

/** Where the last name in `p` starts. */
const lastName = (p: string, shell: Shell): number =>
  Math.max(p.lastIndexOf("/"), shell === "powershell" ? p.lastIndexOf("\\") : -1) + 1;

/** The directory a path is in. */
export function parent(p: string, shell: Shell): string {
  const dir = p.slice(0, lastName(p, shell));
  // The top of a disk keeps its slash: `C:` alone is another place.
  return /^([A-Za-z]:)?[\\/]$/.test(dir) ? dir : dir.slice(0, -1);
}

/** The last name in a path. */
export const base = (p: string, shell: Shell): string => p.slice(lastName(p, shell));

const cd = (dir: string, shell: Shell): string => `cd ${shellWord(dir, shell)}`;

/** Clones the user's content repository to where nntp2 looks for it. */
export const cloneByHand = (meDir: string, shell: Shell): string =>
  `${cd(parent(meDir, shell), shell)}\ngit clone <git URL> ${shellWord(base(meDir, shell), shell)}`;

/** Puts a key file in place, and lets only its owner read it, as `createKeyFile` does. */
export function copyKey(keyFile: string, shell: Shell): string {
  const file = shellWord(base(keyFile, shell), shell);
  const own =
    shell === "sh"
      ? `chmod 600 ${file}`
      : // The first takes off permissions of the file's own, which the second would leave.
        `icacls ${file} /reset\nicacls ${file} /inheritance:r /grant:r "*$([Security.Principal.WindowsIdentity]::GetCurrent().User.Value):F"`;
  return `${cd(parent(keyFile, shell), shell)}\ncp <your backup> ${file}\n${own}`;
}

/** Takes the profiles of `others` out of the content repository, signed as `author`. */
export function removeProfiles(
  meDir: string,
  others: readonly string[],
  author: { readonly name: string; readonly publicKey: string },
  shell: Shell,
): string {
  const as = `-c user.name=${author.name} -c user.email=${author.publicKey}@nntp2.invalid`;
  return [
    cd(meDir, shell),
    `git rm -r ${others.join(" ")}`,
    `git ${as} commit -m "Remove other profiles"`,
    "git push",
  ].join("\n");
}
