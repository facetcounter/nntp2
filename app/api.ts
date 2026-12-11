/**
 * The local app's JSON API. Takes every path as an argument, so tests can
 * run it against a temp content repository without touching configuration.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  connect,
  ConnectError,
  disconnect,
  DisconnectError,
  listConnections,
  refreshConnections,
} from "../src/connections.ts";
import { buildFeed, type Feed, feedNames } from "../src/feed.ts";
import { isEmoji } from "../src/item.ts";
import { parseRef, type Ref } from "../src/ref.ts";
import {
  createKeyFile,
  editOwnItem,
  initRepository,
  loadKeyFile,
  ownStatus,
  publish,
  PublishError,
  publishState,
  react,
  removeOwnItem,
  unreact,
  updateOwnProfile,
  writeOwnItem,
} from "../src/store.ts";
import { readTrees } from "../src/tree.ts";

export interface Paths {
  readonly meDir: string;
  readonly keyFile: string;
  readonly connectionsDir: string;
}

/** An error the user caused, answered with status 400. */
class BadRequest extends Error {}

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
export async function handleApi(req: IncomingMessage, res: ServerResponse, paths: Paths): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (!url.pathname.startsWith("/api/")) return false;
  const route = `${req.method ?? "GET"} ${url.pathname}`;
  try {
    const body = await route_(route, req, paths);
    send(res, 200, body);
  } catch (e) {
    if (e instanceof NotFound) send(res, 404, { error: `no route ${route}` });
    else if (e instanceof BadRequest) send(res, 400, { error: e.message });
    else send(res, 500, { error: e instanceof Error ? e.message : String(e) });
  }
  return true;
}

class NotFound extends Error {}

async function route_(route: string, req: IncomingMessage, paths: Paths): Promise<unknown> {
  const { meDir, keyFile, connectionsDir } = paths;
  switch (route) {
    case "GET /api/status":
      return ownStatus(meDir, keyFile);

    case "POST /api/init": {
      const location = field(await readJson(req), "location")?.trim();
      if (!location) throw new BadRequest("give the git URL of your content repository");
      const status = await ownStatus(meDir, keyFile);
      if (status.stage !== "no-repo") throw new BadRequest(`cannot clone at stage ${status.stage}`);
      try {
        return await initRepository(meDir, keyFile, location);
      } catch (e) {
        throw new BadRequest(e instanceof Error ? e.message : String(e));
      }
    }

    case "POST /api/keygen": {
      const status = await ownStatus(meDir, keyFile);
      if (status.stage !== "no-key") throw new BadRequest(`cannot create a key at stage ${status.stage}`);
      await createKeyFile(meDir, keyFile);
      return ownStatus(meDir, keyFile);
    }

    case "POST /api/profile": {
      const body = await readJson(req);
      const handle = field(body, "handle");
      const bio = field(body, "bio");
      if (handle === undefined && bio === undefined) throw new BadRequest("give a handle or a bio");
      const identity = await loadKeyFile(keyFile);
      try {
        await updateOwnProfile(meDir, identity, {
          ...(handle === undefined ? {} : { handle }),
          ...(bio === undefined ? {} : { bio }),
        });
      } catch (e) {
        throw new BadRequest(e instanceof Error ? e.message : String(e));
      }
      return ownStatus(meDir, keyFile);
    }

    case "GET /api/connections":
      return listConnections(connectionsDir, await connectionLines(paths));

    case "POST /api/connections": {
      const body = await readJson(req);
      const location = field(body, "location")?.trim();
      const alias = field(body, "alias")?.trim() || undefined;
      const key = field(body, "key")?.trim() || undefined;
      if (!location) throw new BadRequest("give the location of their content repository");
      await readyStatus(paths);
      try {
        await connect(meDir, await loadKeyFile(keyFile), connectionsDir, {
          location,
          ...(alias === undefined ? {} : { alias }),
          ...(key === undefined ? {} : { key }),
        });
      } catch (e) {
        if (e instanceof ConnectError) throw new BadRequest(e.message);
        throw e;
      }
      return listConnections(connectionsDir, await connectionLines(paths));
    }

    case "POST /api/connections/remove": {
      const key = field(await readJson(req), "key")?.trim();
      if (!key) throw new BadRequest("give the public key of the connection to remove");
      await readyStatus(paths);
      try {
        await disconnect(meDir, await loadKeyFile(keyFile), connectionsDir, key);
      } catch (e) {
        if (e instanceof DisconnectError) throw new BadRequest(e.message);
        throw e;
      }
      return listConnections(connectionsDir, await connectionLines(paths));
    }

    case "POST /api/connections/refresh":
      return refreshConnections(connectionsDir, await connectionLines(paths));

    case "GET /api/feed":
      return feed(paths);

    case "POST /api/posts": {
      const body = await readJson(req);
      const title = field(body, "title")?.trim() || undefined;
      const text = field(body, "text");
      if (text === undefined || text.trim() === "") throw new BadRequest("write something to post");
      if (title !== undefined && /[\r\n]/.test(title)) throw new BadRequest("a title is one line");
      await readyStatus(paths);
      await writeOwnItem(meDir, await loadKeyFile(keyFile), {
        ...(title === undefined ? {} : { title }),
        body: new TextEncoder().encode(text),
      });
      return feed(paths);
    }

    case "POST /api/replies": {
      const body = await readJson(req);
      const ref = refField(body);
      const text = field(body, "text");
      if (text === undefined || text.trim() === "") throw new BadRequest("write something to reply");
      await readyStatus(paths);
      await writeOwnItem(meDir, await loadKeyFile(keyFile), { refs: [ref], body: new TextEncoder().encode(text) });
      return feed(paths);
    }

    case "POST /api/reactions":
    case "POST /api/reactions/remove": {
      const body = await readJson(req);
      const ref = refField(body);
      const emoji = field(body, "emoji");
      if (emoji === undefined || !isEmoji(emoji)) throw new BadRequest('"emoji" must be one emoji');
      await readyStatus(paths);
      const identity = await loadKeyFile(keyFile);
      if (route.endsWith("/remove")) await unreact(meDir, identity, ref, emoji);
      else await react(meDir, identity, ref, emoji);
      return feed(paths);
    }

    case "POST /api/items/edit": {
      const body = await readJson(req);
      const ref = await ownRef(body, paths);
      const title = field(body, "title")?.trim();
      const text = field(body, "text");
      if (text === undefined || text.trim() === "") throw new BadRequest("write something");
      if (title !== undefined && /[\r\n]/.test(title)) throw new BadRequest("a title is one line");
      try {
        await editOwnItem(meDir, await loadKeyFile(keyFile), ref.id, {
          ...(title === undefined ? {} : { title: title === "" ? null : title }),
          body: new TextEncoder().encode(text),
        });
      } catch (e) {
        throw new BadRequest(e instanceof Error ? e.message : String(e));
      }
      return feed(paths);
    }

    case "POST /api/items/remove": {
      const ref = await ownRef(await readJson(req), paths);
      if (!(await removeOwnItem(meDir, ref.author, ref.id))) throw new BadRequest("there is nothing there to remove");
      return feed(paths);
    }

    case "GET /api/publish":
      await readyStatus(paths);
      return publishState(meDir, keyFile);

    case "POST /api/publish": {
      const body = await readJson(req);
      if (typeof body !== "object" || body === null || (body as Record<string, unknown>)["confirm"] !== true) {
        throw new BadRequest('publishing is permanent. Send "confirm": true to publish.');
      }
      await readyStatus(paths);
      try {
        return (await publish(meDir, keyFile)).state;
      } catch (e) {
        if (e instanceof PublishError) throw new BadRequest(e.message);
        throw e;
      }
    }

    default:
      throw new NotFound();
  }
}

/** The user's status, or a 400 if they have no profile yet. */
async function readyStatus(paths: Paths) {
  const status = await ownStatus(paths.meDir, paths.keyFile);
  if (status.profile === undefined) throw new BadRequest("make your profile first");
  return status;
}

/** The feed, read from the trees on disk. No network, and no cache. */
async function feed(paths: Paths): Promise<Feed> {
  const status = await readyStatus(paths);
  const profile = status.profile!;
  const items = await readTrees(paths.meDir, profile.publicKey, paths.connectionsDir, profile.connections);
  return buildFeed(items, profile.publicKey, feedNames(profile));
}

async function connectionLines(paths: Paths) {
  return (await readyStatus(paths)).profile!.connections;
}

function send(res: ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

const MAX_BODY = 64 * 1024;

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BadRequest("request body too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new BadRequest("request body is not JSON");
  }
}

/** The `ref` field, which must name the user's own content. Anything else is a 400. */
async function ownRef(body: unknown, paths: Paths): Promise<Ref> {
  const ref = refField(body);
  const { profile } = await readyStatus(paths);
  if (ref.author !== profile!.publicKey) throw new BadRequest("you can change only your own content");
  return ref;
}

/** The `ref` field of a JSON object, parsed. A missing or bad one is a 400. */
function refField(body: unknown): Ref {
  const text = field(body, "ref");
  const ref = text === undefined ? undefined : parseRef(text);
  if (ref === undefined) throw new BadRequest('"ref" must be <public key>/<contentid>[/<version>]');
  return ref;
}

/** A string field of a JSON object, or undefined if it is absent. */
function field(body: unknown, key: string): string | undefined {
  if (typeof body !== "object" || body === null) throw new BadRequest("request body must be an object");
  const value = (body as Record<string, unknown>)[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new BadRequest(`"${key}" must be a string`);
  return value;
}
