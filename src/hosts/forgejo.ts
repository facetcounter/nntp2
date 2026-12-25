/**
 * A Forgejo server, such as Codeberg, as a `GitHost`, through its HTTP API
 * under `/api/v1`. It signs in with the token for its host in
 * `NNTP2_HOST_TOKENS`, and in no other way. Requests go over HTTPS only and
 * follow no redirect, which would give the token to another address. Node only.
 */
import { howToSignIn } from "../destination.ts";
import { type GitHost, type Hosted, HostError } from "./host.ts";

/** The address of a request, refused unless it is over HTTPS with no user name or password in it. */
export function httpsOnly(address: string): URL {
  const url = new URL(address);
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
    throw new HostError(
      `${url.host} would be asked over ${url.protocol.replace(/:$/, "")}. nntp2 sends a token over HTTPS only.`,
    );
  }
  return url;
}

/** The page of `host` that makes a token, and what the token must allow. */
const makeToken = (host: string) =>
  `Make one at https://${host}/user/settings/applications that allows "repository" to read and write and "user" to read`;

/**
 * The Forgejo server at `host`, called `name` in messages, which signs in with
 * `token`. With no token, every request is refused before it is sent, with
 * what to do.
 */
export function forgejo(host: string, name: string, token: string | undefined): GitHost {
  /** `text` without the token: a host can say what it was sent. */
  const bare = (text: string) => (token === undefined ? text : text.replaceAll(token, "…"));

  async function api(method: "GET" | "POST", path: string, body?: unknown): Promise<Response | undefined> {
    if (token === undefined) {
      throw new HostError(`there is no token for ${host}. ${makeToken(host)}. ${howToSignIn({ host })}`);
    }
    const url = httpsOnly(`https://${host}/api/v1/${path}`);
    let answer: Response;
    try {
      answer = await fetch(url, {
        method,
        headers: {
          accept: "application/json",
          authorization: `token ${token}`,
          "user-agent": "nntp2",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new HostError(`this computer could not reach ${host}.`);
    }
    if (answer.status >= 300 && answer.status < 400) {
      const to = answer.headers.get("location") ?? "another address";
      throw new HostError(
        `${host} sent this to ${bare(to)}, and nntp2 gives the token to ${host} alone. Check that ${host} is the host you mean.`,
      );
    }
    if (answer.status === 401) {
      throw new HostError(
        `${host} refused the token: it is wrong, or it has expired. ${makeToken(host)}. ${howToSignIn({ host })}`,
      );
    }
    if (answer.status === 403) {
      throw new HostError(
        `${host} did not allow it: ${bare(await said(answer))}. ${makeToken(host)}. ${howToSignIn({ host })}`,
      );
    }
    if (answer.status === 404) return undefined;
    if (!answer.ok)
      throw new HostError(`${host} answered with the error ${answer.status}: ${bare(await said(answer))}.`);
    return answer;
  }

  /** What a good answer holds. The error of `json` quotes the start of the answer, so it goes no further. */
  async function read(answer: Response | undefined): Promise<unknown> {
    try {
      return await answer?.json();
    } catch {
      throw new HostError(
        `${host} did not answer as a Forgejo server does. Check that ${host} is the host you mean, and that no page to sign in to a network is in between.`,
      );
    }
  }

  return {
    name,
    async account() {
      const user = (await read(await api("GET", "user"))) as { login?: unknown } | undefined;
      if (typeof user?.login !== "string") throw new HostError(`${host} did not say which account the token is for.`);
      return user.login;
    },
    async find(fullName) {
      const repo = (await read(await api("GET", `repos/${fullName}`))) as Repository | undefined;
      return repo === undefined ? undefined : hosted(host, repo);
    },
    async create(fullName) {
      const repoName = fullName.slice(fullName.indexOf("/") + 1);
      const made = await api("POST", "user/repos", {
        name: repoName,
        private: false,
        auto_init: false,
        description: "Signed posts, written with nntp2",
      });
      if (made === undefined) throw new HostError(`${host} could not make ${fullName}.`);
    },
  };
}

/** What Forgejo says about a repository, as far as nntp2 reads it. */
interface Repository {
  readonly private?: unknown;
  readonly clone_url?: unknown;
  readonly ssh_url?: unknown;
}

/**
 * The repository's two addresses: people read the HTTPS one, and git pushes to
 * the SSH one. With a token for the host, git sends that one over HTTPS too.
 */
function hosted(host: string, repo: Repository): Hosted {
  if (typeof repo.clone_url !== "string") throw new HostError(`${host} did not give the address of the repository.`);
  httpsOnly(repo.clone_url);
  return {
    location: repo.clone_url,
    ...(typeof repo.ssh_url === "string" && repo.ssh_url !== "" ? { push: repo.ssh_url } : {}),
    isPublic: repo.private === false,
  };
}

/** The message in a Forgejo error. */
async function said(answer: Response): Promise<string> {
  const body = (await answer.json().catch(() => ({}))) as { message?: unknown };
  return typeof body.message === "string" && body.message !== "" ? body.message.replace(/\.$/, "") : `${answer.status}`;
}
