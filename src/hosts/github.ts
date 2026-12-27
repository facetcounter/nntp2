/**
 * GitHub, as a `GitHost` in `host.ts`, and what only GitHub can do: listing
 * the repositories of an account, and the check for `src/troubleshoot.ts`. The first goes through GitHub's own
 * command-line tool, `gh`, which holds the user's sign-in. The second asks
 * GitHub's API with no sign-in, as everything that reads does. This is the only
 * file that does either, apart from git itself running `gh` for a push.
 */
import { execFile } from "node:child_process";
import { shellHere } from "../files.ts";
import { githubRepository, httpsAddress } from "../githubaddress.ts";
import { installCommand } from "../shell.ts";
import { type GitHost, type Hosted, HostError } from "./host.ts";

/** GitHub could not be asked, or said no. The message says what to do. */
export class GitHubError extends HostError {}

/** Runs `gh`, which never stops to ask. `missing` stands for GitHub's answer that there is no such repository. */
function gh(args: readonly string[], missing?: RegExp): Promise<string | undefined> {
  const env = { ...process.env, GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", NO_COLOR: "1" };
  return new Promise((resolve, reject) => {
    execFile("gh", args, { env, timeout: 60_000 }, (error, stdout, stderr) => {
      if (error === null) resolve(stdout.trim());
      else if (missing?.test(stderr)) resolve(undefined);
      else if (error.code === "ENOENT") {
        reject(
          new GitHubError(
            `GitHub's command-line tool, gh, is not installed. Run ${installCommand(shellHere())}, or find or make the repository on github.com and give its URL.`,
          ),
        );
      } else if (error.code === 4) {
        // What `gh` exits with when nobody is signed in.
        reject(
          new GitHubError(
            'this computer is not signed in to GitHub. In a terminal, run "gh auth login", choose HTTPS, then try again.',
          ),
        );
      } else reject(new GitHubError(`GitHub did not do it: ${stderr.trim() || error.message}`));
    });
  });
}

/** The account that `gh` is signed in to. Throws when there is none. */
async function account(): Promise<string> {
  return (await gh(["api", "user", "--jq", ".login"])) ?? "";
}

/** The repository `<account>/<name>`, or undefined if GitHub has none. */
async function findRepository(fullName: string): Promise<Hosted | undefined> {
  const found = await gh(
    ["repo", "view", fullName, "--json", "url,sshUrl,visibility"],
    /Could not resolve to a Repository/,
  );
  if (found === undefined) return undefined;
  const { url, sshUrl, visibility } = JSON.parse(found) as { url: string; sshUrl: string; visibility: string };
  const protocol = await gh(["config", "get", "git_protocol", "--host", "github.com"]);
  return { location: protocol === "ssh" ? sshUrl : `${url}.git`, isPublic: visibility === "PUBLIC" };
}

/** Makes `<account>/<name>` on GitHub, public and with nothing in it. */
async function createRepository(fullName: string): Promise<void> {
  await gh(["repo", "create", fullName, "--public", "--description", "Signed posts, written with nntp2"]);
}

/** GitHub, through `gh`, which holds the user's sign-in. */
export const github: GitHost = { name: "GitHub", account, find: findRepository, create: createRepository };

const API = "https://api.github.com/";

/** Asks GitHub's API with no sign-in. Throws when GitHub cannot be reached. */
function web(path: string): Promise<Response> {
  return fetch(API + path, {
    headers: { accept: "application/vnd.github+json", "user-agent": "nntp2" },
    signal: AbortSignal.timeout(15_000),
  });
}

/** What GitHub's API has at `path`, which is public, or undefined if it has nothing there. */
async function webJson(path: string): Promise<unknown> {
  let answer: Response;
  try {
    answer = await web(path);
  } catch {
    throw new GitHubError("this computer could not reach api.github.com.");
  }
  if (answer.status === 404) return undefined;
  if (await isLimit(answer)) {
    throw new GitHubError(
      `GitHub has answered as many lookups by account name as it will for now from this network. ${tryAgain(answer)} The address of their repository works at once: give that instead.`,
    );
  }
  if (!answer.ok) throw new GitHubError(`GitHub answered with the error ${answer.status}.`);
  return answer.json();
}

/**
 * Whether GitHub refused because it was asked too much. It says 403 for other
 * reasons too. For a limit on many questions in a short time, it may say so
 * only in the text of its answer.
 */
async function isLimit(answer: Response): Promise<boolean> {
  if (answer.status === 429) return true;
  if (answer.status !== 403) return false;
  if (answer.headers.get("x-ratelimit-remaining") === "0" || answer.headers.has("retry-after")) return true;
  return /rate limit/i.test(await answer.text().catch(() => ""));
}

/**
 * When GitHub's limit ends, as a sentence that says what to do. It says how
 * long and not a clock time, because the user's time zone is not known here.
 * It names no time when GitHub gave none.
 */
function tryAgain(answer: Response): string {
  const seconds = (name: string) => {
    const value = answer.headers.get(name);
    return value !== null && /^\d+$/.test(value) ? Number(value) : undefined;
  };
  // The hourly limit ends at a time in seconds since 1970. GitHub gives that
  // time with every answer, so it says nothing while questions remain.
  const reset = answer.headers.get("x-ratelimit-remaining") === "0" ? seconds("x-ratelimit-reset") : undefined;
  const wait = seconds("retry-after") ?? (reset === undefined ? undefined : reset - Date.now() / 1000);
  if (wait === undefined) return "Try again later.";
  const minutes = Math.max(1, Math.ceil(wait / 60));
  return minutes === 1 ? "Try again in 1 minute." : `Try again in ${minutes} minutes.`;
}

const PAGE = 100;
/** Enough for nearly everyone, and a limit on how long one lookup takes. */
const PAGES = 10;

/**
 * The git addresses of the repositories of `account` that are named as
 * content repositories are by convention, the latest pushed to first.
 * Undefined when GitHub has no such account.
 */
export async function contentRepositories(account: string): Promise<string[] | undefined> {
  const found: string[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const listed = await webJson(`users/${account}/repos?sort=pushed&per_page=${PAGE}&page=${page}`);
    if (listed === undefined) return undefined;
    if (!Array.isArray(listed)) throw new GitHubError("GitHub did not answer with a list of repositories.");
    for (const { full_name: name } of listed as { full_name?: unknown }[]) {
      const repository = typeof name === "string" ? githubRepository(`https://github.com/${name}`) : undefined;
      if (repository !== undefined && /-nntp2$/i.test(repository.name)) found.push(httpsAddress(repository));
    }
    if (listed.length < PAGE) break;
  }
  return found;
}

/** Why GitHub cannot be reached from this computer, or undefined when it answers. */
export async function unreachable(): Promise<string | undefined> {
  try {
    await web("");
    return undefined;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause.message : undefined;
    return cause ?? (e instanceof Error ? e.message : String(e));
  }
}
