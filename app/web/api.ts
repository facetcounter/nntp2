/** Calls the local app's server. Every call returns parsed JSON or throws. */
import type { EventAnswer } from "../../src/events.ts";
import type { OfferKind } from "../../src/offers.ts";
import type {
  Acknowledged,
  ApiError,
  AppState,
  ChangedMemory,
  ConnectedRepository,
  ConnectionDetails,
  Connections,
  ConnectSteps,
  CreatedRepository,
  Feed,
  FoundConnections,
  FoundItem,
  FoundSignIns,
  GhostPosts,
  GhostProgress,
  Ghosts,
  Groups,
  Buckets,
  GuestCode,
  GuestCommands,
  GuestQuestion,
  Guests,
  Hosting,
  HostingQuestion,
  JoinedRepository,
  Marked,
  MemoryView,
  MovedConnection,
  MovedRepository,
  PulledVoters,
  Publishes,
  PublishState,
  Reacted,
  RemovedFile,
  RemovedItem,
  SentMessage,
  ServerState,
  Signed,
  SignedResult,
  SignIns,
  Status,
  TitledGroup,
  Troubleshooting,
  Trust,
  Unacknowledged,
  Unmarked,
  Unreacted,
  Voted,
} from "../types.ts";
import type { ConnectHost } from "../../src/connect/hosts.ts";
import type { GuestBucket } from "../../src/guests/hosts.ts";

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  const json = (await res.json()) as T | ApiError;
  if (!res.ok) throw new Error((json as ApiError).error ?? res.statusText);
  return json as T;
}

/** An image to post: the bytes of its file in base64, and what it shows. */
/**
 * What `repository init` takes: a git URL, with `push` when this computer pushes
 * to another one, or the address of a static host and where its files are put.
 */
export interface InitRequest {
  /** Left out for Firebase Hosting, which gives the site its address. */
  readonly location?: string;
  readonly firebase?: true;
  readonly push?: string;
  readonly directory?: string;
  readonly endpoint?: string;
  readonly region?: string;
  readonly bucket?: string;
  readonly prefix?: string;
  readonly publicRead?: boolean;
  readonly host?: string;
  readonly port?: string;
  readonly user?: string;
  readonly folder?: string;
}

/** A token or a key to keep, as `sign-in set` takes it. */
export type NewSignIn =
  | { readonly host: string; readonly token: string }
  | { readonly name: string; readonly keyId: string; readonly secret: string }
  | { readonly firebase: string; readonly keyFile: string };

/** What `repository connect` takes. The key or the token is there only when one was pasted. */
export interface ConnectRequest {
  readonly host: ConnectHost;
  readonly region: string;
  /** The name of a key that nntp2 has, or of a profile that was found. */
  readonly signIn?: string;
  readonly keyId?: string;
  readonly secret?: string;
  readonly token?: string;
  /** What the bucket is named after, for someone with no profile yet. */
  readonly handle?: string;
  readonly confirm?: true;
}

/** How someone who hosts guests signs in at Amazon: with a profile that was found, or with a key that they pasted. */
export type GuestSignIn = { readonly signIn: string } | { readonly keyId: string; readonly secret: string };

/** What every verb of `guest` takes that signs in. At Backblaze nntp2 has a key and a bucket of its own. */
export type AtGuestHost = (GuestBucket & { readonly host: "aws" } & GuestSignIn) | { readonly host: "backblaze" };

/** What takes no sign-in and gives lines for Amazon's own tool, for the shell of this computer unless it says another. */
export interface ForLines extends GuestBucket {
  readonly host: "aws";
  readonly commands: true;
  readonly shell?: "sh";
}

export interface PostImage {
  readonly data: string;
  readonly alt: string;
}

/** A new offer, as `offer create` takes it. */
export interface NewOffer {
  readonly kind: OfferKind;
  readonly title: string;
  readonly text: string;
  readonly images: readonly PostImage[];
  readonly until?: string;
}

/**
 * A new event, as `event create` takes it. Both times are in UTC. With `offer`,
 * `<public key>/<contentid>`, it is attached to that, and needs no title.
 */
export interface NewEvent {
  readonly title?: string;
  readonly offer?: string;
  readonly when: string;
  readonly ends?: string;
  readonly text: string;
  readonly images: readonly PostImage[];
  /** The public key of everyone invited to a private event. Absent: it is public. */
  readonly with?: readonly string[];
}

/** The next version of something of your own. `ends` is for an event, in UTC, and `null` takes its end off. */
export interface Edit {
  readonly ref: string;
  readonly title?: string;
  readonly text: string;
  readonly ends?: string | null;
  readonly leaveOut?: boolean;
}

/** A new vote, as `motion create` takes it. `closes` is a time in UTC. */
export interface NewVote {
  readonly title: string;
  readonly text: string;
  readonly options: readonly string[];
  /** The public key of each voter but the user. */
  readonly voters: readonly string[];
  readonly required: readonly string[];
  readonly closes: string;
  readonly quorum?: number;
  readonly pass?: number;
  readonly private: boolean;
  readonly notVoting: boolean;
}

/** A repository to make, as `repository create` takes it. */
export interface NewRepository {
  readonly name: string;
  readonly host: "github.com" | "codeberg.org";
  readonly confirm?: true;
  readonly shown?: string;
}

/** When to publish. "At once" needs a yes, and the `hash` of the state that the user saw. */
export type Choice =
  | { readonly publish: Extract<Publishes, "on-demand"> }
  | { readonly publish: Extract<Publishes, "at-once">; readonly confirm: true; readonly shown: string };

/** One call for each verb the app uses, at the route with the verb's name, and one for each route that is no verb. */
export const api = {
  status: () => call<Status>("GET", "identity/show"),
  /**
   * Makes the repository in the user's GitHub account, unless it is there already, and clones it. A result with
   * `existing` changed nothing, and `confirm`, with the public key from it as `shown`, is a yes.
   */
  createRepository: (request: NewRepository) => call<CreatedRepository>("POST", "repository/create", request),
  /** `push` is the address to push to, when it is not the one people read. */
  init: (request: InitRequest) => call<Status>("POST", "repository/init", request),
  /** The tokens and keys there are, with no part of any value. */
  signIns: () => call<SignIns>("GET", "sign-in/list"),
  /** Keeps one in `.env`. Call it through `useKeepSignIn`, which forgets the value. */
  keepSignIn: (request: NewSignIn) => call<SignIns>("POST", "sign-in/set", request),
  /** The profiles that another tool left on this computer, by name alone. Looks there, so call it only when asked to. */
  findSignIns: () => call<FoundSignIns>("GET", "sign-in/find"),
  /** Makes a bucket in your account and publishes there. Call it through `useConnectAccount`, which forgets what was pasted. */
  connectAccount: (request: ConnectRequest) => call<ConnectedRepository>("POST", "repository/connect", request),
  /** Publishes in a place that someone shares. Call it through `useJoinPlace`, which forgets the code. */
  joinPlace: (code: string) => call<JoinedRepository>("POST", "repository/join", { code }),
  /** What is set up at Backblaze to host guests, from this computer alone. */
  hosting: () => call<Hosting>("GET", "hosting/show?host=backblaze"),
  /** Makes a bucket there and a key that nntp2 keeps. Call it through `useHostingVerbs`, which forgets what was pasted. */
  setUpHosting: (request: { readonly host: "backblaze"; readonly keyId: string; readonly secret: string }) =>
    call<Hosting>("POST", "hosting/create", request),
  /** Deletes that key. A result with a `question` changed nothing, and `confirm` is a yes to it. */
  endHosting: (request: { readonly host: "backblaze"; readonly confirm?: true }) =>
    call<Hosting | HostingQuestion>("POST", "hosting/remove", request),
  /** The buckets in your account at Amazon. Call it through `useGuestVerbs`, which forgets the sign-in. */
  buckets: (request: { readonly host: "aws" } & GuestSignIn) => call<Buckets>("POST", "bucket/list", request),
  /** Lets someone publish in a folder of your bucket. Call it, and the four after it, through `useGuestVerbs`, which forgets the sign-in and the code. */
  createGuest: (request: AtGuestHost & { readonly label: string; readonly folder?: string }) =>
    call<GuestCode>("POST", "guest/create", request),
  /** Who may publish in your bucket. `sizes` takes a request for each thousand files. */
  guests: (request: AtGuestHost & { readonly sizes: boolean }) => call<Guests>("POST", "guest/list", request),
  /** Ends a code. The files stay. */
  stopGuest: (request: AtGuestHost & { readonly folder: string }) => call<Guests>("POST", "guest/stop", request),
  /** A result with a `question` removed nothing, and `confirm` is a yes to it. With `key`, only the files of that public key go. */
  removeGuest: (request: AtGuestHost & { readonly folder: string; readonly key?: string; readonly confirm?: true }) =>
    call<Guests | GuestQuestion>("POST", "guest/remove", request),
  /** Makes the code from a key that you made at the host yourself. */
  guestCode: (request: GuestBucket & { readonly folder: string; readonly keyId: string; readonly secret: string }) =>
    call<GuestCode>("POST", "guest/code", request),
  /** The four after this give the lines for Amazon's own tool that do what the verb would. That signs in nowhere and asks nobody. */
  createGuestLines: (request: ForLines & { readonly label: string; readonly folder?: string }) =>
    call<GuestCommands>("POST", "guest/create", request),
  guestLines: (request: ForLines & { readonly sizes: boolean }) => call<GuestCommands>("POST", "guest/list", request),
  stopGuestLines: (request: ForLines & { readonly folder: string }) =>
    call<GuestCommands>("POST", "guest/stop", request),
  /** A result with a `question` has no lines, and `confirm` is a yes to it. */
  removeGuestLines: (request: ForLines & { readonly folder: string; readonly key?: string; readonly confirm?: true }) =>
    call<GuestCommands | GuestQuestion>("POST", "guest/remove", request),
  /** How far the one that runs has got, or how far the last one got. */
  connectSteps: () => call<ConnectSteps>("GET", "repository/connecting"),
  /** Moves your repository. What you publish goes to both places until `finishMove`. */
  moveRepository: (request: InitRequest | { name: string }) =>
    call<MovedRepository>("POST", "repository/move", request),
  /** A result with a `question` changed nothing, and `confirm` is a yes to it. */
  finishMove: (confirm: boolean) => call<MovedRepository>("POST", "repository/move", { finish: true, confirm }),
  keygen: () => call<Status>("POST", "identity/create"),
  profile: (change: { handle?: string; bio?: string }) => call<Status>("POST", "identity/set", change),
  /** What the app remembers about the user, which only they can open. */
  memory: () => call<MemoryView>("GET", "memory/show"),
  /** Puts `value` in the place of the whole part. A result with a `question` changed nothing, and `confirm` is a yes. */
  setMemory: (request: { part: "preferences" | "opened"; value: Readonly<Record<string, string>>; confirm?: true }) =>
    call<ChangedMemory>("POST", "memory/set", request),
  connections: () => call<Connections>("GET", "connection/list"),
  /** `who` is a username on GitHub or an address. */
  find: (who: string) => call<FoundConnections>("POST", "connection/find", { who }),
  connect: (request: { location: string; alias?: string; key?: string; trust?: Trust }) =>
    call<Connections>("POST", "connection/create", request),
  /** `name` is what the connection is called, or its public key. `null` takes the step out. */
  editConnection: (request: { name: string; trust: Trust | null }) =>
    call<Connections>("POST", "connection/edit", request),
  /** What is known about one connection. `name` is its public key, or what it is called. */
  connection: (name: string) => call<ConnectionDetails>("GET", `connection/show?name=${encodeURIComponent(name)}`),
  refresh: () => call<Connections>("POST", "connection/pull"),
  /** `who` is a connection's public key or an address. */
  troubleshoot: (who: string) => call<Troubleshooting>("POST", "connection/troubleshoot", { who }),
  /** Tests the place the user publishes to: that anyone can read it, that this computer can publish to it, and that nothing there is newer. */
  testPlace: () => call<Troubleshooting>("POST", "repository/test", {}),
  /**
   * Reads a connection at another address: the one it moved to, or `location`. A result with a `question` changed
   * nothing, and `confirm` is a yes to it.
   */
  moveConnection: (request: { name: string; location?: string; confirm?: boolean }) =>
    call<MovedConnection>("POST", "connection/move", request),
  /** `name` is what the connection is called, or its public key. */
  disconnect: (name: string) => call<Connections>("POST", "connection/remove", { name }),
  feed: () => call<Feed>("GET", "feed/show"),
  /** `connection` is a public key. */
  ghosts: (connection: string) => call<Ghosts>("GET", `ghost/list?connection=${encodeURIComponent(connection)}`),
  previewGhost: (key: string) => call<GhostPosts>("POST", "ghost/preview", { key }),
  checkGhosts: (ref: string) => call<Feed>("POST", "ghost/check", { ref }),
  /** `ref` is the missing reply of a stand-in. */
  findGhost: (ref: string) => call<Feed>("POST", "ghost/find", { ref }),
  /** Reads one item that a link names, `<public key>/<contentid>`, from its author's repository. Keeps no copy. */
  findItem: (ref: string) => call<FoundItem>("POST", "item/find", { ref }),
  /** No verb: how far a check that runs has got, which only the server that runs it knows. */
  ghostProgress: (ref: string) => call<GhostProgress>("GET", `ghost/progress?ref=${encodeURIComponent(ref)}`),
  /** No verb: has the server forget what a check of the post found, and what lookups in its thread found. */
  hideGhosts: (ref: string) => call<Feed>("POST", "ghost/hide", { ref }),
  groups: () => call<Groups>("GET", "group/list"),
  /** Reads the people in your groups who are not connections. */
  pullGroups: () => call<Groups>("POST", "group/pull"),
  /** `who` is the public key of everyone in the group but you, here and below. */
  stopGroup: (who: readonly string[]) => call<Groups>("POST", "group/stop", { with: who }),
  resumeGroup: (who: readonly string[]) => call<Groups>("POST", "group/resume", { with: who }),
  setTitle: (who: readonly string[], title: string) => call<TitledGroup>("POST", "group/set", { with: who, title }),
  send: (who: readonly string[], text: string) => call<SentMessage>("POST", "message/create", { with: who, text }),
  /** With `private`, only you and the public keys in `to` can read it. */
  post: (request: {
    title?: string;
    text: string;
    images: readonly PostImage[];
    private?: boolean;
    to?: readonly string[];
  }) => call<Signed>("POST", "post/create", request),
  /** The picture is square and small enough already: the page cuts it before it sends it. */
  photo: (request: { image: PostImage; caption: string }) => call<Signed>("POST", "photo/create", request),
  /** `until` is the moment from which it has ended, in UTC. */
  offer: (request: NewOffer) => call<Signed>("POST", "offer/create", request),
  /** Says whether an offer of yours can be had now. */
  switchOffer: (request: { ref: string; available: boolean }) => call<Signed>("POST", "offer/edit", request),
  /** Says that you are interested in an offer, which everyone who reads you sees. */
  interest: (ref: string) => call<Signed>("POST", "answer/create", { ref, word: "interested" }),
  event: (request: NewEvent) => call<Signed>("POST", "event/create", request),
  /** Calls off an event of yours. Nothing takes that back. */
  cancelEvent: (ref: string) => call<Signed>("POST", "event/cancel", { ref }),
  /** Says whether you come to an event, which everyone who reads you sees, or everyone invited to a private one. */
  answer: (request: { ref: string; word: EventAnswer }) => call<Signed>("POST", "answer/create", request),
  /** Takes back your answer to an event or an offer. */
  unanswer: (ref: string) => call<Unreacted>("POST", "answer/remove", { ref }),
  reply: (request: { ref: string; text: string }) => call<Signed>("POST", "reply/create", request),
  react: (request: { ref: string; emoji: string }) => call<Reacted>("POST", "reaction/create", request),
  unreact: (request: { ref: string; emoji: string }) => call<Unreacted>("POST", "reaction/remove", request),
  /** Acknowledges the version `ref` names, or confirms it when it is an acknowledgement of your own item. */
  acknowledge: (ref: string) => call<Acknowledged>("POST", "acknowledgement/create", { ref }),
  unacknowledge: (ref: string) => call<Unacknowledged>("POST", "acknowledgement/remove", { ref }),
  /** Marks the version `ref` names as trustworthy, in place of a mark of yours on another text of it. */
  trust: (ref: string) => call<Marked>("POST", "trustmark/create", { ref }),
  untrust: (ref: string) => call<Unmarked>("POST", "trustmark/remove", { ref }),
  /** `leaveOut` signs a private one again although some of its readers cannot be reached. */
  edit: (request: Edit) => call<Signed>("POST", "item/edit", request),
  /** Starts a vote. The user votes too, unless `notVoting`. */
  startVote: (request: NewVote) => call<Signed>("POST", "motion/create", request),
  /** Votes, once and for good. `ref` is the motion. */
  vote: (request: { ref: string; choice: number | "abstain" }) => call<Voted>("POST", "vote/create", request),
  /** Without `shown`, signs nothing and gives the result to show. With it, signs that result and nothing else. */
  signResult: (request: { ref: string; shown?: string }) => call<SignedResult>("POST", "result/create", request),
  /** Reads the voters you do not follow, of `ref`. A result with a `question` read nothing, and `confirm` is a yes. */
  pullVoters: (request: { ref: string; confirm?: boolean }) => call<PulledVoters>("POST", "motion/pull", request),
  /** Removes every version when `ref` names none, and otherwise only the one it names. */
  /** A result with a `question` removed nothing, and `confirm` is a yes to it. */
  remove: (ref: string, confirm?: true) => call<RemovedItem>("POST", "item/remove", { ref, confirm }),
  /** Removes an image of yours that no post uses. */
  removeFile: (name: string) => call<RemovedFile>("POST", "file/remove", { name }),
  publishState: () => call<PublishState>("GET", "repository/changes"),
  /** Signs your files in an older format again, in the newest. Publishes nothing. */
  upgrade: () => call<PublishState>("POST", "repository/upgrade"),
  /** `shown` is the `hash` of the state that the user saw. Anything else is refused. */
  publish: (shown: string) => call<PublishState>("POST", "repository/publish", { confirm: true, shown }),
  /** Publishes everything that is saved, for someone who chose to publish at once. Refused for anyone else. */
  publishAtOnce: () => call<PublishState>("POST", "repository/publish", { atOnce: true }),
  /** Chooses when to publish. Publishes nothing by itself. */
  choosePublish: (choice: Choice) => call<Status>("POST", "repository/set", choice),
  /** Chooses the most bytes of an image in a private post. A larger one is made smaller. */
  limitPrivateImages: (privateImageBytes: number) => call<Status>("POST", "repository/set", { privateImageBytes }),
  /** Publishes your profile, and leaves everything else that waits. */
  publishProfile: () => call<PublishState>("POST", "repository/publish", { confirm: true, only: "profile" }),
  /** Publishes your private memory alone, for your other computers. */
  publishMemory: () => call<PublishState>("POST", "repository/publish", { confirm: true, only: "memory" }),
  /** Puts everything back to what is published. `shown` is as for `publish`. */
  discard: (shown: string) => call<PublishState>("POST", "repository/discard", { confirm: true, shown }),
  /** Which version of nntp2 this is, and what is new as far as it knows. */
  app: () => call<AppState>("GET", "app/show"),
  /** Asks where nntp2 came from whether there is anything new. */
  checkApp: () => call<AppState>("POST", "app/check"),
  /** Gets the new version. The server restarts once it has answered, with the state from before that. */
  updateApp: (commit: string) => call<AppState>("POST", "app/update", { commit }),
  /** No verb: about the server that answers. */
  server: () => call<ServerState>("GET", "server"),
  /** Starts the server again with the code that is on disk, once it has answered with the state from before that. */
  restart: () => call<ServerState>("POST", "server/restart"),
};
