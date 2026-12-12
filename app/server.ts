/**
 * The local app: the JSON API and the React front end on one port, for the
 * user whose content repository is at `me.dir`. Run with `npm start`.
 */
import http from "node:http";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { createServer as createVite } from "vite";
import { config, root } from "../src/config.ts";
import { handleApi, isOwnOrigin } from "./api.ts";

const port = Number(process.env["PORT"] ?? 4000);
if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error(`bad PORT ${process.env["PORT"]}`);

const server = http.createServer();
const vite = await createVite({
  root: path.join(root, "app/web"),
  // A cache for each port: servers for several users started at once would
  // otherwise rebuild one shared cache at the same moment and break it.
  cacheDir: path.join(root, "node_modules", ".vite", `port-${port}`),
  configFile: false,
  plugins: [react()],
  appType: "spa",
  server: {
    middlewareMode: true,
    hmr: { server },
    // Without this, Vite serves every file under the repository, and me/ is there.
    fs: { allow: ["app/web", "src", "node_modules"].map((d) => path.join(root, d)) },
  },
  logLevel: "warn",
});

server.on("request", (req, res) => {
  if (!isOwnOrigin(req, port)) {
    res.writeHead(403, { "content-type": "text/plain" }).end("This app answers only its own page.\n");
    return;
  }
  handleApi(req, res, config)
    .then((handled) => {
      if (!handled) vite.middlewares(req, res);
    })
    .catch((e: unknown) => {
      res.writeHead(500).end(String(e));
    });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`nntp2 app for ${config.meDir}`);
  console.log(`open http://localhost:${port}`);
});
