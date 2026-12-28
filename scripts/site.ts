/**
 * Serves or builds the site in `site/`, the pages published on GitHub Pages.
 *
 *     npm run site                serve it with live reload
 *     npm run site -- --build     write site/dist/
 *
 * The roadmap is read from `docs/plans/` here and handed to the pages as the
 * module `virtual:plans`. See .claude/skills/site/SKILL.md.
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import react from "@vitejs/plugin-react";
import { build, createServer, type InlineConfig, type Plugin } from "vite";
import { parsePlan, type Plan, STATES } from "../site/roadmap.ts";

const root = path.resolve(import.meta.dirname, "..");
const siteDir = path.join(root, "site");
const plansDir = path.join(root, "docs", "plans");

/** The pages. Each is an HTML file in `site/`. */
export const PAGES: readonly string[] = [
  "index.html",
  "verbs.html",
  "hosting.html",
  "cryptography.html",
  "flows.html",
  "cryptography-more.html",
  "groups.html",
  "roadmap.html",
  "contributing.html",
  "what-happened.html",
];

/** Every plan in `docs/plans/`, in the order of its folder and then its name. */
export function readPlans(dir: string = plansDir): Plan[] {
  return STATES.flatMap((state) =>
    fs
      .readdirSync(path.join(dir, state))
      .filter((file) => file.endsWith(".md"))
      .sort()
      .map((file) => parsePlan(file.slice(0, -3), state, fs.readFileSync(path.join(dir, state, file), "utf8"))),
  );
}

/** Serves the plans to the pages as `virtual:plans`, and reloads when a plan changes. */
function plans(): Plugin {
  const id = "virtual:plans";
  const resolved = `\0${id}`;
  return {
    name: "nntp2-plans",
    resolveId: (source) => (source === id ? resolved : undefined),
    load: (loaded) => (loaded === resolved ? `export default ${JSON.stringify(readPlans())};` : undefined),
    configureServer(server) {
      server.watcher.add(plansDir);
      const changed = (file: string): void => {
        if (!file.startsWith(plansDir)) return;
        const module = server.moduleGraph.getModuleById(resolved);
        if (module !== undefined) server.moduleGraph.invalidateModule(module);
        server.ws.send({ type: "full-reload" });
      };
      server.watcher.on("add", changed).on("change", changed).on("unlink", changed);
    },
  };
}

const shared: InlineConfig = {
  root: siteDir,
  configFile: false,
  // Relative addresses: the site is served under /nntp2/ on GitHub Pages.
  base: "./",
  plugins: [react(), plans()],
  cacheDir: path.join(root, "node_modules", ".vite", "site"),
};

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { build: { type: "boolean" }, port: { type: "string" } } });
  if (values.build === true) {
    await build({
      ...shared,
      build: {
        outDir: path.join(siteDir, "dist"),
        emptyOutDir: true,
        rollupOptions: { input: PAGES.map((page) => path.join(siteDir, page)) },
      },
    });
    return;
  }
  const server = await createServer({
    ...shared,
    server: {
      host: "127.0.0.1",
      port: Number(values.port ?? 4300),
      // Without this, Vite serves every file under the repository, and me/ is there.
      fs: { allow: ["site", "src", "node_modules"].map((d) => path.join(root, d)) },
    },
  });
  await server.listen();
  server.printUrls();
}

if (import.meta.main) await main();
