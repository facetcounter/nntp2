/**
 * The local app: the JSON API and the React front end on one port, for the
 * user whose content repository is at `me.dir`. Run with `npm start`.
 */
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { createServer as createVite } from "vite";
import { appPort, config, root, startEnv } from "../src/config.ts";
import { commitAt, isRepository } from "../src/git.ts";
import { keepBytesOf } from "../src/own/bytes.ts";
import { startOwnMemory } from "../src/own/memory.ts";
import { applyRestart, applyUpdate } from "../src/update.ts";
import { handleApi, isOwnOrigin, type Running } from "./api.ts";
import { askAtTerminal, choosePort, startOn } from "./port.ts";

// Read first, so that a change made while the rest starts shows as one.
const started = isRepository(root) ? commitAt(root, "HEAD")?.commit : undefined;

const atTerminal = process.stdin.isTTY && process.stdout.isTTY;
const chosen = await choosePort(appPort(), atTerminal ? askAtTerminal : undefined);
if ("problem" in chosen) stop(chosen.problem);
const { port } = chosen;

/** Ends before the app has started, and says how to start it on a port that the user names. */
function stop(problem: string): never {
  console.error(`${problem} nntp2 did not start. To start it on a port you choose, such as 12345, run:\n`);
  console.error(`  ${startOn(12345)}\n`);
  // At a terminal the user has read why, and npm would add an error of its own.
  // On Windows, start.cmd keeps its window open only for a code that is not 0.
  process.exit(atTerminal && process.platform !== "win32" ? 0 : 1);
}

const app: Running = {
  root,
  startedAt: new Date().toISOString(),
  ...(started === undefined ? {} : { commit: started }),
  restart: (commit) => void restart(commit),
};

try {
  await keepBytesOf(config.meDir, config.keyFile);
  const problem = await startOwnMemory(config.meDir, config.keyFile);
  if (problem !== undefined) console.error(problem);
} catch (e) {
  // The page still starts, and says what is wrong with the key or the repository.
  console.error(`could not check ${config.meDir}: ${e instanceof Error ? e.message : String(e)}`);
}

const server = http.createServer();
const vite = await createVite({
  root: path.join(root, "app/web"),
  // A cache for each port: servers for several users started at once would
  // otherwise rebuild one shared cache at the same moment and break it.
  cacheDir: path.join(root, "node_modules", ".vite", `port-${port}`),
  configFile: false,
  plugins: [react()],
  resolve: {
    alias: {
      // The build that Markdown gets for a page uses `document`, which the worker in app/web/quick.ts does not have.
      "decode-named-character-reference": fileURLToPath(import.meta.resolve("decode-named-character-reference")),
    },
  },
  appType: "spa",
  server: {
    middlewareMode: true,
    hmr: { server },
    // Without this, Vite serves every file under the repository, and me/ is there.
    fs: { allow: ["app/web", "src", "node_modules"].map((d) => path.join(root, d)) },
  },
  logLevel: "warn",
});

/** The requests that are not answered yet. */
let inFlight = 0;
let restarting = false;

server.on("request", (req, res) => {
  if (restarting) {
    // Vite is closed, and might never answer.
    res.writeHead(503, { connection: "close" }).end();
    return;
  }
  inFlight++;
  res.once("close", () => inFlight--);
  if (!isOwnOrigin(req, port)) {
    res.writeHead(403, { "content-type": "text/plain" }).end("This app answers only its own page.\n");
    return;
  }
  handleApi(req, res, { ...config, startEnv }, app)
    .then((handled) => {
      if (!handled) vite.middlewares(req, res);
    })
    .catch((e: unknown) => {
      res.writeHead(500).end(String(e));
    });
});

// Another program can take the port while the rest starts.
server.once("error", (e) => stop(`Port ${port} cannot be used: ${e.message}.`));
server.listen(port, "127.0.0.1", () => {
  console.log(`nntp2 app for ${config.meDir}${config.branch === undefined ? "" : ` on branch ${config.branch}`}`);
  console.log(`open http://localhost:${port}`);
  if (atTerminal) console.log(`to start on another port, such as 12345: ${startOn(12345)}`);
});

/** How long to wait for requests. Publishing to a slow host takes minutes, and one that hangs must end too. */
const DRAIN = 5 * 60_000;

/**
 * Puts the update to `commit` in place, if there is one, and replaces this
 * process with a new one that runs the same command. It keeps the process id,
 * the terminal and the port.
 */
async function restart(commit?: string): Promise<void> {
  console.log(commit === undefined ? "nntp2 is restarting." : "nntp2 is restarting to update.");
  restarting = true;
  try {
    // Vite first: it watches the files, and would send the new front end to a page that still talks to this server.
    await vite.close();
    server.close();
    // Something that is being saved or published is not cut short.
    for (const end = Date.now() + DRAIN; inFlight > 0 && Date.now() < end;)
      await new Promise((resolve) => setTimeout(resolve, 50));
    if (commit !== undefined) {
      await applyUpdate(root, commit);
      console.log(`Updated to ${commit.slice(0, 12)}.`);
    } else if (started !== undefined) {
      applyRestart(root, started);
    }
  } catch (e) {
    // What is in place still starts, and after an update that failed it still offers that.
    console.error(
      `could not ${commit === undefined ? "put the packages in place" : "update"}: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  try {
    process.execve!(process.execPath, [process.execPath, ...process.execArgv, ...process.argv.slice(1)], {
      ...startEnv,
      // The user may have chosen it when this process started.
      PORT: String(port),
    });
  } catch (e) {
    console.error(`could not start again: ${e instanceof Error ? e.message : String(e)}. Run "npm start".`);
    process.exit(1);
  }
}
