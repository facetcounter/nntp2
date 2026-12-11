/** Calls the local app's server. Every call returns parsed JSON or throws. */
import type { ApiError, Connections, Feed, PublishState, Status } from "../types.ts";

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  const json = (await res.json()) as T | ApiError;
  if (!res.ok) throw new Error((json as ApiError).error ?? res.statusText);
  return json as T;
}

export const api = {
  status: () => call<Status>("GET", "status"),
  init: (location: string) => call<Status>("POST", "init", { location }),
  keygen: () => call<Status>("POST", "keygen"),
  profile: (change: { handle?: string; bio?: string }) => call<Status>("POST", "profile", change),
  connections: () => call<Connections>("GET", "connections"),
  connect: (request: { location: string; alias?: string; key?: string }) =>
    call<Connections>("POST", "connections", request),
  refresh: () => call<Connections>("POST", "connections/refresh"),
  disconnect: (key: string) => call<Connections>("POST", "connections/remove", { key }),
  feed: () => call<Feed>("GET", "feed"),
  post: (request: { title?: string; text: string }) => call<Feed>("POST", "posts", request),
  reply: (request: { ref: string; text: string }) => call<Feed>("POST", "replies", request),
  react: (request: { ref: string; emoji: string }) => call<Feed>("POST", "reactions", request),
  unreact: (request: { ref: string; emoji: string }) => call<Feed>("POST", "reactions/remove", request),
  edit: (request: { ref: string; title?: string; text: string }) => call<Feed>("POST", "items/edit", request),
  remove: (ref: string) => call<Feed>("POST", "items/remove", { ref }),
  publishState: () => call<PublishState>("GET", "publish"),
  publish: () => call<PublishState>("POST", "publish", { confirm: true }),
};
