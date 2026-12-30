/**
 * The local app's JSON API: a route for each verb in `src/verbs/`, at
 * `/api/<thing>/<action>`. Takes every path as an argument, so tests can run
 * it against a temp content repository without touching configuration.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { IMAGE_TYPES, imageKind, MAX_IMAGE_BYTES, MAX_IMAGES } from "../src/image.ts";
import type { Bytes } from "../src/keys.ts";
import { contentKey } from "../src/feed.ts";
import { commitAt } from "../src/git.ts";
import { stepsOf } from "../src/connect/tries.ts";
import { progressOf } from "../src/ghosts.ts";
import { appUpdate, prepareAppUpdate } from "../src/verbs/app.ts";
import { eventCreate } from "../src/verbs/event.ts";
import { fileGet } from "../src/verbs/file.ts";
import { hideGhosts } from "../src/verbs/ghost.ts";
import { VERBS } from "../src/verbs/index.ts";
import { refField } from "../src/verbs/input.ts";
import { offerCreate } from "../src/verbs/offer.ts";
import { photoCreate } from "../src/verbs/photo.ts";
import { postCreate } from "../src/verbs/post.ts";
import { methodOf, NotFound, type Paths, Refused, refusing } from "../src/verbs/verb.ts";
import { appState, prepareRestart, UpdateError, whyNoRestart } from "../src/update.ts";
import type { GhostProgress, ServerState } from "../src/views.ts";

export type { Paths };

/** The server that answers: the code it runs, and how to have it run newer code. */
export interface Running {
  /** The checkout of the code. */
  readonly root: string;
  /** When it started, as an ISO time. */
  readonly startedAt: string;
  /** The commit it started from. Absent when the code is not in a git repository. */
  readonly commit?: string;
  /** Puts `commit` in place, which is prepared, and starts again from it. Without one, starts again from what is on disk. */
  restart(commit?: string): void;
}

/** The servers that are getting an update, or restarting into one. */
const updating = new WeakSet<Running>();

/**
 * Reports whether a request comes from this app's own page. A page on another
 * site can make the browser send requests to 127.0.0.1, so checking where
 * the server listens is not enough. A foreign `Host` also stops DNS
 * rebinding, where another site's name is pointed at 127.0.0.1.
 */
export function isOwnOrigin(req: IncomingMessage, port: number): boolean {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (req.headers.host === undefined || !hosts.includes(req.headers.host)) return false;
  const origin = req.headers.origin;
  return origin === undefined || hosts.some((h) => origin === `http://${h}`);
}

/**
 * Answers a request under `/api/`. Returns false for any other path, so the
 * caller can serve the front end.
 */
export async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  paths: Paths,
  app: Running,
): Promise<boolean> {
  const { pathname, searchParams } = new URL(req.url ?? "/", "http://localhost");
  if (!pathname.startsWith("/api/")) return false;
  try {
    await answer(req, res, pathname, searchParams, { ...paths, root: app.root }, app);
  } catch (e) {
    const code = e instanceof NotFound ? 404 : e instanceof Refused ? 400 : 500;
    send(res, code, { error: e instanceof Error ? e.message : String(e) });
  }
  return true;
}

/** Runs the verb that the method and the path name, and sends its result. */
async function answer(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  query: URLSearchParams,
  paths: Paths,
  app: Running,
): Promise<void> {
  const method = req.method ?? "GET";
  // These five are not verbs: they are about this process, and a command is a process of its own.
  if (method === "GET" && pathname === "/api/server") {
    send(res, 200, serverState(app));
    return;
  }
  if (method === "POST" && pathname === "/api/server/restart") {
    await startAgain(res, app);
    return;
  }
  if (method === "GET" && pathname === "/api/ghost/progress") {
    const none: GhostProgress = { checked: 0, of: 0 };
    send(res, 200, progressOf(paths.meDir, contentKey(refField(Object.fromEntries(query)))) ?? none);
    return;
  }
  if (method === "GET" && pathname === "/api/repository/connecting") {
    send(res, 200, stepsOf(paths.meDir));
    return;
  }
  if (method === "POST" && pathname === "/api/ghost/hide") {
    send(res, 200, await hideGhosts(paths, await readJson(req, MAX_BODY)));
    return;
  }
  const [thing, action, ...rest] = pathname.slice("/api/".length).split("/");
  const verb = VERBS.find((v) => v.thing === thing && v.action === action);
  // An `img` can only name a path, so the input of `file get` is in it: `<public key>/<name>`, and for an image of a
  // private post `/<contentid>/<version>` after that.
  const inPath = verb === fileGet ? [2, 4] : [0];
  if (verb === undefined || method !== methodOf(verb) || !inPath.includes(rest.length)) {
    throw new NotFound(`no route ${method} ${pathname}`);
  }
  if (verb === fileGet) {
    const [author, name, ...item] = rest;
    const input = fileGet.input({ author, name, ...(item.length === 0 ? {} : { item: item.join("/") }) });
    sendFile(res, await fileGet.run(paths, input));
    return;
  }
  const given =
    method === "POST"
      ? await readJson(req, WITH_IMAGES.includes(verb) ? MAX_POST_BODY : MAX_BODY)
      : Object.fromEntries(query);
  if (verb === appUpdate) {
    await update(res, paths, appUpdate.input(given), app);
    return;
  }
  send(res, 200, await verb.run(paths, verb.input(given)));
}

function serverState({ root, startedAt, commit }: Running): ServerState {
  if (commit === undefined || commitAt(root, "HEAD")?.commit === commit) return { startedAt, stale: false };
  const blocked = whyNoRestart(root, commit);
  return { startedAt, stale: true, ...(blocked === undefined ? {} : { blocked }) };
}

/** Starts the server again when the code changed under it. Sends the state from before that, as `update` does. */
async function startAgain(res: ServerResponse, app: Running): Promise<void> {
  const { root, commit } = app;
  const state = serverState(app);
  if (commit === undefined || !state.stale) throw new Refused("the app runs the code that is on disk already");
  await thenRestart(res, app, undefined, async () => {
    await refusing(prepareRestart(root, commit, process.env), UpdateError);
    return state;
  });
}

/**
 * Prepares an update, answers, and only then has the server restart into it:
 * there is no server to answer afterwards. The state it sends is therefore the
 * one before the update.
 */
async function update(res: ServerResponse, paths: Paths, input: { commit: string }, app: Running): Promise<void> {
  await thenRestart(res, app, input.commit, async () => {
    await prepareAppUpdate(paths, input);
    return appState(app.root);
  });
}

/** Sends what `prepare` returns, and restarts once that is sent. One at a time. */
async function thenRestart(
  res: ServerResponse,
  app: Running,
  commit: string | undefined,
  prepare: () => Promise<unknown>,
): Promise<void> {
  if (updating.has(app)) throw new Refused("an update or a restart is running already");
  updating.add(app);
  let state;
  try {
    state = await prepare();
  } catch (e) {
    updating.delete(app);
    throw e;
  }
  // `close` comes after the last byte, and also when the page went away without waiting for it.
  if (res.destroyed) app.restart(commit);
  else res.once("close", () => app.restart(commit));
  send(res, 200, state);
}

/** Sends an image. */
function sendFile(res: ServerResponse, bytes: Bytes): void {
  res.writeHead(200, {
    // `file get` gives nothing but an image of a kind that the format has.
    "content-type": IMAGE_TYPES[imageKind(bytes)!],
    "content-length": bytes.length,
    "cache-control": "no-store",
    // Someone else made this file: the browser may draw it, and nothing more.
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
    // Another site's page could otherwise load it to learn whom you read.
    "cross-origin-resource-policy": "same-origin",
  });
  res.end(bytes);
}

function send(res: ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

const MAX_BODY = 64 * 1024;

/** The verbs whose input has images in it. */
const WITH_IMAGES: readonly unknown[] = [postCreate, photoCreate, offerCreate, eventCreate];

/** A post carries its images, and a photo its picture, which base64 makes a third larger. */
const MAX_POST_BODY = 2 * MAX_BODY + MAX_IMAGES * Math.ceil(MAX_IMAGE_BYTES / 3) * 4;

/** The body, parsed. An empty one is an empty input: several verbs take none. */
async function readJson(req: IncomingMessage, max: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > max) throw new Refused("request body too large");
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new Refused("request body is not JSON");
  }
}
