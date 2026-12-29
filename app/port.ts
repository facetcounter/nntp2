/** Chooses the port the app listens on, when the one in the settings may be in use. */
import net from "node:net";
import readline from "node:readline";
import { shellHere } from "../src/files.ts";
import { type Shell, startCommand } from "../src/shell.ts";

const LAST_PORT = 65535;

/** Whether something answers on `port` at `host`. */
function answers(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (is: boolean) => {
      socket.destroy();
      resolve(is);
    };
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    // Windows takes two seconds to say that nothing is there.
    socket.setTimeout(500, () => done(false));
  });
}

function canListen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
}

/**
 * Whether the app can have `port` to itself. Listening is not enough to tell:
 * macOS allows it beside a program that listens on every address, or on `::1`,
 * and `localhost` in a browser could then reach that program.
 */
export async function isFree(port: number): Promise<boolean> {
  const taken = await Promise.all([answers(port, "127.0.0.1"), answers(port, "::1")]);
  return !taken.includes(true) && (await canListen(port));
}

async function nextFree(after: number, free: typeof isFree): Promise<number | undefined> {
  for (let port = after + 1; port <= LAST_PORT; port++) if (await free(port)) return port;
  return undefined;
}

/**
 * `wanted` when it is free. Otherwise `ask` gets one question, which offers the
 * next free port: its answer is a port, or empty to take the one offered.
 * When that gives no port to start on, `problem` says why.
 */
export async function choosePort(
  wanted: number,
  ask: ((question: string) => Promise<string | undefined>) | undefined,
  free: typeof isFree = isFree,
): Promise<{ readonly port: number } | { readonly problem: string }> {
  if (await free(wanted)) return { port: wanted };
  const inUse = `Port ${wanted} is already in use.`;
  if (ask === undefined) return { problem: inUse };
  const offered = await nextFree(wanted, free);
  const offer = offered === undefined ? "Type a port: " : `Press Enter to start on port ${offered}, or type a port: `;
  const answer = (await ask(`${inUse} ${offer}`))?.trim();
  if (answer === undefined) return { problem: "No port was chosen." };
  if (answer === "") return offered === undefined ? { problem: "No port was chosen." } : { port: offered };
  const port = /^\d+$/.test(answer) ? Number(answer) : 0;
  if (port < 1 || port > LAST_PORT) return { problem: `A port is a number from 1 to ${LAST_PORT}.` };
  return (await free(port)) ? { port } : { problem: `Port ${port} cannot be used.` };
}

/** The command that starts the app on a port the user names. */
export function startOn(port: number, shell: Shell = shellHere()): string {
  return `${shell === "sh" ? `PORT=${port}` : `$env:PORT=${port};`} ${startCommand(shell)}`;
}

/** Asks at the terminal. Undefined when the user presses Ctrl-C or Ctrl-D. */
export function askAtTerminal(question: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
    const stopped = () => {
      console.log();
      resolve(undefined);
    };
    terminal.once("close", stopped);
    terminal.question(question, (answer) => {
      terminal.off("close", stopped);
      terminal.close();
      resolve(answer);
    });
  });
}
