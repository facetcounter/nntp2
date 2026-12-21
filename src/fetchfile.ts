/**
 * Fetches one file over HTTPS from an address that someone else chose. It
 * reaches only public addresses, follows no redirect, sends nothing about who
 * is reading, and stops at a size and at a silence. Node only.
 */
import dns from "node:dns";
import type { IncomingMessage } from "node:http";
import https from "node:https";
import net from "node:net";
import type { Bytes } from "./keys.ts";

/** The host answered, and not with the file. Any other error means that it could not be reached, or stopped half way. */
export class NotServed extends Error {}

/** Gives the bytes at `url`, of which there may be at most `most`. Stops when `signal` does. */
export type FetchFile = (url: string, most: number, signal?: AbortSignal) => Promise<Bytes>;

/** How long nothing may arrive, in milliseconds. */
const SILENCE = 30_000;

/** How many connections to one host are open at once. */
export const AT_ONCE = 8;

/** The IPv4 networks that are not on the public internet, or are for something other than one computer there. */
const NOT_PUBLIC = new net.BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  // Multicast, and what is reserved above it.
  ["224.0.0.0", 3],
] as const) {
  NOT_PUBLIC.addSubnet(network, bits);
}

/** The eight numbers of an IPv6 address. */
function groupsOf(address: string): number[] {
  // The parser gives one spelling, with no IPv4 part. It refuses a zone, such as `%en0`.
  const [head = "", tail] = new URL(`http://[${address}]/`).hostname.slice(1, -1).split("::");
  const numbers = (part: string) => (part === "" ? [] : part.split(":").map((group) => parseInt(group, 16)));
  if (tail === undefined) return numbers(head);
  const [first, last] = [numbers(head), numbers(tail)];
  return [...first, ...Array<number>(8 - first.length - last.length).fill(0), ...last];
}

/** Whether `address`, an IP address, is that of a computer on the public internet. */
export function isPublic(address: string): boolean {
  if (net.isIPv4(address)) return !NOT_PUBLIC.check(address);
  if (!net.isIPv6(address)) return false;
  let groups: number[];
  try {
    groups = groupsOf(address);
  } catch {
    return false;
  }
  const [a, b, c, d, e, f, g, h] = groups as [number, number, number, number, number, number, number, number];
  // An IPv4 address in IPv6 form, or as a network without IPv4 writes it (NAT64). The IPv4 address decides.
  const mapped = a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0xffff;
  const nat64 = a === 0x64 && b === 0xff9b && c === 0 && d === 0 && e === 0 && f === 0;
  if (mapped || nat64) return isPublic([g >> 8, g & 0xff, h >> 8, h & 0xff].join("."));
  // Only 2000::/3 is given out. In it, these are for tunnels, protocols and examples.
  if (a < 0x2000 || a > 0x3fff) return false;
  return !((a === 0x2001 && (b < 0x200 || b === 0xdb8)) || a === 0x2002 || (a === 0x3fff && b < 0x1000));
}

export interface Reach {
  /** Whether an IP address may be reached. */
  readonly allowed?: (address: string) => boolean;
  /** Certificates to trust in place of the usual ones. */
  readonly ca?: string;
  readonly silence?: number;
}

/**
 * Makes a function that fetches files. Everything but a test uses `fetchFile`:
 * only a test, which has a server on this computer, gives another `Reach`.
 */
export function fileFetcher({ allowed = isPublic, ca, silence = SILENCE }: Reach = {}): FetchFile {
  const refuse = (host: string) =>
    new Error(`${host} is on this computer or its own network, and only public addresses are read`);
  // Its own, and not the shared one, so that a connection that another rule allowed is never used again here.
  const agent = new https.Agent({ keepAlive: true, maxSockets: AT_ONCE });

  /** Looks up a name, and checks each address it gives. The connection is made to one of those, with no second lookup. */
  const lookup: net.LookupFunction = (host, options, done) => {
    dns.lookup(host, { ...options, all: true }, (error, found) => {
      if (error !== null) return done(error, "", 0);
      const [first] = found;
      if (first === undefined || !found.every(({ address }) => allowed(address))) return done(refuse(host), "", 0);
      if (options.all === true) done(null, found);
      else done(null, first.address, first.family);
    });
  };

  const once = (url: URL, most: number, signal?: AbortSignal): Promise<Bytes> =>
    new Promise((resolve, reject) => {
      const request = https.request(url, {
        agent,
        lookup,
        timeout: silence,
        // The same for everyone. Some hosts turn away a request that names no program.
        headers: { "User-Agent": "nntp2", Accept: "*/*", "Accept-Encoding": "identity" },
        ...(ca === undefined ? {} : { ca }),
        ...(signal === undefined ? {} : { signal }),
      });
      request.on("timeout", () => request.destroy(new Error(`timed out: nothing came for ${silence / 1000} seconds`)));
      request.on("error", (e: NodeJS.ErrnoException) => {
        reject(request.reusedSocket && e.code === "ECONNRESET" ? new Dropped() : plain(e));
      });
      request.on("response", (response) => {
        const problem = problemWith(response);
        if (problem !== undefined) {
          reject(new NotServed(problem));
          request.destroy();
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > most) {
            reject(new NotServed(`it is larger than ${most / 1_000_000} MB`));
            request.destroy();
          } else chunks.push(chunk);
        });
        response.on("error", (e) => reject(plain(e)));
        response.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
      });
      request.end();
    });

  return async (address, most, signal) => {
    const url = new URL(address);
    if (url.protocol !== "https:") throw new Error("only an HTTPS address is read");
    // `lookup` is not asked about a host that is an IP address already. The parser has put it in its usual form.
    const host = url.hostname.replace(/^\[(.*)\]$/, "$1");
    if (net.isIP(host) !== 0 && !allowed(host)) throw refuse(host);
    try {
      return await once(url, most, signal);
    } catch (e) {
      // The host closed a connection that was kept open, just as it was used again.
      if (e instanceof Dropped) return once(url, most, signal);
      throw e;
    }
  };
}

class Dropped extends Error {
  override message = "the host closed the connection";
}

function problemWith({ statusCode = 0 }: IncomingMessage): string | undefined {
  if (statusCode === 200) return undefined;
  if (statusCode >= 300 && statusCode < 400)
    return "the host sends readers on to another address, which is not followed";
  // Some hosts say 403 for a file that is not there.
  if (statusCode === 404 || statusCode === 410 || statusCode === 403)
    return `the host has no such file (${statusCode})`;
  return `the host answered with an error (${statusCode})`;
}

/** An error whose message says something. Node gives none when each of several addresses failed. */
function plain(e: NodeJS.ErrnoException): Error {
  return e.message === "" ? new Error(`could not connect: ${e.code ?? "no reason given"}`, { cause: e }) : e;
}

export const fetchFile: FetchFile = fileFetcher();
