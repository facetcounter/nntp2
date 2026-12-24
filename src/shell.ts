/**
 * Commands for the user to copy into a terminal, in the shell of the system
 * that nntp2 runs on. Also runs in a browser, which must be told the shell and
 * never guess it: `shellHere` in `src/files.ts` says which it is.
 */

/** `powershell` is Windows PowerShell 5.1, the one that comes with Windows. */
export type Shell = "powershell" | "sh";

/** `text` as one word of a command. */
export function shellWord(text: string, shell: Shell): string {
  if (shell === "sh") {
    return /^[\w@%+=:,./~-]+$/.test(text) && !text.startsWith("~") ? text : `'${text.replaceAll("'", "'\\''")}'`;
  }
  if (/^[\w+=:./\\-][\w@+=:./\\~-]*$/.test(text)) return text;
  // PowerShell takes curly quotes for straight ones, and two of any of them for one that is part of the text.
  return `'${text.replace(/['\u2018-\u201b]/g, "$&$&")}'`;
}

/**
 * An address as one word of a command. Someone else can have written it, and a
 * shell would run what is in it. On Windows `nntp2` is a batch file, so cmd
 * reads the words again after PowerShell has taken the quotes off. No quoting
 * is safe from both, so an address that cmd could take apart is left out.
 */
export function addressWord(address: string, shell: Shell): string {
  if (shell === "powershell" && /["&|<>^%!()\x00-\x1f]/.test(address)) return "'<the address>'";
  return shellWord(address, shell);
}

/** One line that runs each command only when the one before it worked. Windows PowerShell has no `&&`. */
export function inTurn(commands: readonly string[], shell: Shell): string {
  if (shell === "sh") return commands.join(" && ");
  return commands.reduceRight((rest, command) => `${command}; if ($?) { ${rest} }`);
}

/** As `inTurn`, with each command on a line of its own where the shell can do that. */
export const inTurnLines = (commands: readonly string[], shell: Shell): string =>
  shell === "sh" ? commands.join(" &&\n") : inTurn(commands, shell);

/** Installs what nntp2 needs, from its own directory. */
export const installCommand = (shell: Shell): string =>
  shell === "sh" ? "install/install.sh" : "install\\install.cmd";

/** Starts the app, from its own directory. PowerShell refuses to run `npm`, which is a script there. */
export const startCommand = (shell: Shell): string => (shell === "sh" ? "npm start" : ".\\start.cmd");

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

/** Puts a key file in place, and lets only its owner read it, as `createKeyFile` does. */
export function copyKey(keyFile: string, shell: Shell): string {
  const file = shellWord(base(keyFile, shell), shell);
  const own =
    shell === "sh"
      ? [`chmod 600 ${file}`]
      : [
          // Takes off permissions of the file's own, which the next would leave.
          `icacls ${file} /reset`,
          `icacls ${file} /inheritance:r /grant:r "*$([Security.Principal.WindowsIdentity]::GetCurrent().User.Value):F"`,
        ];
  return inTurnLines([`cd ${shellWord(parent(keyFile, shell), shell)}`, `cp <your backup> ${file}`, ...own], shell);
}
