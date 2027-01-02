/**
 * What the tool reports about a user and their connections. Types only, with no
 * Node code, so the local app's front end can share them.
 */
import type { GuestBucket } from "./guests/hosts.ts";
import type { Fetched } from "./memory.ts";
import type { Connection, Profile, Trust } from "./profile.ts";
import type { Shell } from "./shell.ts";

/** How far a user has got with setting up their content repository. */
export type Stage = "no-repo" | "no-key" | "wrong-key" | "no-profile" | "not-published" | "ready";

/** When what the user writes is published: when they ask for it, or with each thing they do. */
export type Publishes = "on-demand" | "at-once";

export interface Status {
  /** The branch published to and read from, when the configuration names one. */
  readonly branch?: string;
  readonly stage: Stage;
  /** The user's choice, for all their computers. Their profile publishes itself with either. */
  readonly publishes: Publishes;
  /** The user's choice, for all their computers: the most bytes of an image in a private post. A larger one is scaled down. */
  readonly privateImageBytes: number;
  readonly meDir: string;
  readonly keyFile: string;
  /** For the commands that the page shows. The browser can be on another system, and must not guess. */
  readonly shell: Shell;
  readonly publicKey?: string;
  /**
   * The public key whose tree is committed in the content repository, when the
   * key file is missing or is for another key. Set only at `no-key` and
   * `wrong-key`, and only when there is exactly one tree.
   */
  readonly committedKey?: string;
  readonly profile?: Profile;
  /** The address people read you at. Absent when the content repository has no `origin`, or none that gives one. */
  readonly location?: string;
  /**
   * The `origin` of the content repository, when it is an SSH address that says
   * nothing about where people can read it. There is then no `location`.
   */
  readonly unreadableOrigin?: string;
  /** The place the user publishes to. Absent when the content repository has no `origin`. */
  readonly destination?: Destination;
  /** Set while the user is moving: from when their repository has another address until they end it. */
  readonly moving?: MovingView;
  /**
   * The public keys of anyone else with a valid profile committed in the
   * content repository. Set only when there are some. No one can connect to
   * a repository with more than one user's profile.
   */
  readonly otherProfiles?: readonly string[];
}

/** The place a user publishes to. Holds no user name, password or token. */
export interface Destination {
  /** What people call it, such as "GitHub", or the name of the host. */
  readonly name: string;
  /** The address people read it at, as `location` in `Status`. Absent when nobody could read it. */
  readonly readAt?: string;
  /** How this computer publishes to it, and to what address. */
  readonly publishesWith: string;
  /** What signs in there. `key` is that of a bucket. `git` is any sign-in that git has, such as the one of `gh`: which one cannot be told. */
  readonly signIn: "token" | "ssh" | "git" | "key" | "none";
  /** The same, in words. */
  readonly signsInWith: string;
  /** Which sign-in that is, for a `token` or a `key`, which can be a key file. */
  readonly signInOf?: SignInOf;
  /**
   * There when it is a place that someone else shares: their whole `connection` line, or empty when that is not
   * known. `sharedPlaceNote` in `src/placecode.ts` says what it means for the user.
   */
  readonly sharedBy?: string;
  /** There when it is a bucket of the user's own that they can let others publish in, as the verbs of `guest` name it. */
  readonly shareable?: GuestBucket;
}

/**
 * What a sign-in is for: a git host, a bucket by the name that the user gave its key, or a site at
 * Firebase Hosting, by the name of its key file.
 */
export type SignInOf = { readonly host: string } | { readonly name: string } | { readonly firebase: string };

/** A sign-in that nntp2 has. Never holds any part of a value. */
export type SignIn = SignInOf & {
  /** The names of its lines in `.env`. */
  readonly lines: readonly string[];
  /** Where it comes from. One that is set in the environment wins over `.env`. */
  readonly from: ".env" | "environment";
};

export interface SignIns {
  readonly signIns: readonly SignIn[];
  /** The lines that the environment nntp2 was started with sets, also to nothing. `sign-in set` refuses to change them. */
  readonly fixed?: readonly string[];
  /** Why the tokens for git hosts other than GitHub cannot be read. They are then not in the list. */
  readonly problem?: string;
}

/** A sign-in that another tool left on this computer. Nothing of it but its name was kept. */
export interface FoundSignIn {
  /** How a place names it, such as `aws-profile:default`. */
  readonly signIn: string;
  /** What the tool calls it. */
  readonly name: string;
  /** Why nntp2 cannot sign in with it. */
  readonly problem?: string;
}

export interface FoundSignIns {
  readonly found: readonly FoundSignIn[];
}

/** What connecting an account did so far, or in all. */
export interface ConnectSteps {
  /** The steps that are done, and the one that it stopped at. */
  readonly checks: readonly Check[];
}

/** What `repository connect` gives: the user's status, and what was done at the host. */
export interface ConnectedRepository extends Status, ConnectSteps {
  /** The name of the sign-in. One that was pasted is kept by now, also beside a `question`. */
  readonly signIn: string;
  /** Set when nothing was made or changed at the host yet. `confirm`, with the `signIn`, is a yes. */
  readonly question?: string;
  /** Buckets that nntp2 made at a host in an earlier try, and that nothing uses. */
  readonly unused?: readonly string[];
}

/** What `repository join` gives: the user's status, and what was done. Has no part of the code but `by`. */
export interface JoinedRepository extends Status, ConnectSteps {
  /** The name that the key in the code is kept under. */
  readonly signIn: string;
  /** The `connection` line of the one who shares, to offer to follow them. Nothing was read at the address in it. */
  readonly by?: string;
  /** Set when the user published there already, so that only the sign-in changed, and nothing was signed. */
  readonly renewed?: true;
}

/** A bucket in an account of the user's. */
export interface BucketView {
  readonly bucket: string;
  /** Absent when the host did not say. */
  readonly region?: string;
}

/** What `bucket list` gives. */
export interface Buckets {
  /** Who is signed in at the host. */
  readonly who: string;
  /** Absent when the sign-in may not list them. */
  readonly buckets?: readonly BucketView[];
}

/** What is set up at a host to host guests, on this computer. It has no part of a key. */
export interface Hosting {
  /** Absent when nothing is set up. */
  readonly setUp?: {
    readonly host: "backblaze";
    readonly bucket: string;
    /** The address that people read the bucket at. */
    readonly address: string;
    /** What the key that nntp2 keeps is called at the host. */
    readonly keyName: string;
    /** The file that the key is in. */
    readonly file: string;
  };
  /** What was done that the user may not expect, or what is left for them to do. */
  readonly note?: string;
}

/** What `hosting remove` asks when the key could not be deleted at the host. Nothing was changed. */
export interface HostingQuestion {
  readonly question: string;
}

/** Lines for Amazon's own tool, in place of doing what they do. Nobody was asked anything. */
export interface GuestCommands {
  readonly commands: readonly string[];
  /** The name that `guest create` made for the folder. */
  readonly folder?: string;
  /** What to tell the user when the bucket and its guests could not be kept in their private memory. */
  readonly memoryProblem?: string;
}

/** What `guest create` and `guest code` give. The code is a secret, and is kept nowhere. */
export interface GuestCode {
  readonly folder: string;
  readonly code: string;
  /** The address that people read the folder at. */
  readonly address: string;
  /** What could not be checked. */
  readonly note?: string;
  /** What to tell the user when the bucket and its guests could not be kept in their private memory. */
  readonly memoryProblem?: string;
}

/** A folder that someone publishes in, in a bucket of the user's. */
export interface GuestView {
  readonly folder: string;
  /** What the user calls the guest. Absent when the folder has no key any more, as `made` is. */
  readonly label?: string;
  /** When the key was made, as an ISO time. Backblaze does not say. */
  readonly made?: string;
  /** The public keys that have files there. More than one means that the code was passed on. */
  readonly publicKeys: readonly string[];
  /** What the files take, when it was asked for. */
  readonly bytes?: number;
}

export interface Guests {
  /** Who is signed in at the host. */
  readonly who: string;
  readonly bucket: string;
  readonly guests: readonly GuestView[];
  /** What to tell the user when the bucket and its guests could not be kept in their private memory. */
  readonly memoryProblem?: string;
}

/** What `guest remove` asks before it deletes anything. */
export interface GuestQuestion {
  readonly question: string;
}

/** A move that is going on. What the user publishes goes to `location` in `Status`, and to the old place too. */
export interface MovingView {
  /** The address from before the move. */
  readonly from: string;
  /** Whether the old place has the profile that says where the user publishes now. */
  readonly told: boolean;
  /** Your connections whose own profile, in the copy here, still has your old address. Others may too. */
  readonly stillThere: readonly StillThere[];
}

/** A connection of yours that still reads you at another address than the one you publish at. */
export interface StillThere {
  readonly publicKey: string;
  /** What you call them. */
  readonly name: string;
}

/** What is left behind at a place that the user no longer publishes to. */
export interface Left {
  /** Whether the place may cost money, as one that is not a git host can. */
  readonly costs: boolean;
  /** The lines in `.env` that sign in there, and nowhere that the user publishes now. */
  readonly signIn: readonly string[];
}

/** What `repository move` gives: the user's status as it is now. */
export interface MovedRepository extends Status {
  /** Set when the move was not ended, because someone would lose the user. `confirm` is a yes. */
  readonly question?: string;
  /** Set when a move was ended: what is left at the old place. */
  readonly left?: Left;
}

/** What `repository create` gives: the user's status, and whether the repository had to be made. */
export interface CreatedRepository extends Status {
  /** False when the host had it already, and it was only cloned. */
  readonly created: boolean;
  /** The host's name, such as "GitHub". */
  readonly host: string;
  /** Set when nothing was changed, because the repository holds an identity. `confirm`, with its key as `shown`, is a yes. */
  readonly question?: string;
  /** Set beside `question`: the identity that is there. */
  readonly existing?: ExistingIdentity;
}

/** The identity that a repository on a host holds already. */
export interface ExistingIdentity {
  /** The repository, as `<account>/<name>`. */
  readonly repository: string;
  readonly publicKey: string;
  /** The public key of the key file on this computer, when there is one. It is another. */
  readonly keyHere?: string;
}

export interface ConnectionView {
  /** The directory its copy lives in, inside the connections directory. */
  readonly dir: string;
  /** The `connection` line in your profile. */
  readonly connection: Connection;
  /** Whether the directory holds a copy of their repository. */
  readonly cloned: boolean;
  /** When the copy was last fetched, or made, as an ISO time. */
  readonly fetchedAt?: string;
  /**
   * When a fetch last brought something from them, and the time before that,
   * as the user's private memory has them. `fetchedAt` also moves when a fetch
   * brought nothing. Only the verbs of `connection` give it, and not before
   * the memory has a time for them.
   */
  readonly brought?: Fetched;
  /** Their verified profile, if the copy has one for this public key. */
  readonly profile?: Profile;
  readonly warnings: readonly string[];
  /** Set only in what a fetch returns: they could not be reached. */
  readonly unreachable?: true;
  /**
   * Where they publish now, when their profile in the copy says that it is not
   * the address in your line. Nothing reads it until you ask.
   */
  readonly moved?: string;
  /** Set only beside `unreachable`: other addresses that your other connections read them at. */
  readonly elsewhere?: readonly Elsewhere[];
}

/** Where a connection of yours reads someone whom you read at another address. */
export interface Elsewhere {
  /** The public key of whoever reads them there, and the name of that connection's copy. */
  readonly publicKey: string;
  readonly name: string;
  readonly location: string;
}

export interface Connections {
  readonly connections: readonly ConnectionView[];
  /**
   * Names in the connections directory that no connection in your profile
   * accounts for. Nothing is read from them, and the next fetch deletes them.
   */
  readonly strays: readonly string[];
  /**
   * Only after a fetch, or when one was added or removed: what is wrong with the
   * private memory, which keeps when each connection was fetched.
   */
  readonly memoryProblem?: string;
}

/** What the app remembers about the user, which only they can open. */
export interface MemoryView {
  /** Each part by its name. Absent parts were never set, or have a shape that this code does not know. */
  readonly memory: Readonly<Record<string, unknown>>;
  /** What is wrong with the file, with what to do. After a change: what was wrong with the one that was there. */
  readonly problem?: string;
}

/** What changing the memory gives. */
export interface ChangedMemory extends MemoryView {
  /** Set when nothing was changed, because the file there cannot be used and would be lost. `confirm` is a yes. */
  readonly question?: string;
}

/** What is known about one connection, from what is on disk. See "Trust" in the README. */
export interface ConnectionDetails {
  /** As `connection list` gives it. */
  readonly connection: ConnectionView;
  /** Since when the user has followed them, as the history of the user's profile says. */
  readonly since?: string;
  /** What their profile says about the user. Absent when it could not be read, because then nobody knows. */
  readonly theirs?: TheirLine;
  /** The user's replies and reactions to them. */
  readonly answered: Answers;
  /** Their replies and reactions to the user. */
  readonly answers: Answers;
}

/** What a connection's profile says about the user. */
export interface TheirLine {
  /** Whether it has a line for the user. */
  readonly follows: boolean;
  /** How well they say they know the user, when the line says a step. */
  readonly trust?: Trust;
  /** Since when they have followed the user, as the history of their profile says. */
  readonly since?: string;
}

/** A repository that may be someone to connect to. */
export interface Found {
  /** The git address to connect to. */
  readonly location: string;
  /** Whose profile is there, and what they call themselves. Absent when none could be read. */
  readonly publicKey?: string;
  readonly handle?: string;
  /** What their profile says about them. Absent when it says nothing. */
  readonly bio?: string;
  /** Why it cannot be added. */
  readonly problem?: string;
}

/** What looking for someone gives. */
export interface FoundConnections {
  /** The account on GitHub that was looked through. Absent when an address was given. */
  readonly account?: string;
  readonly found: readonly Found[];
}

/** One test of what fetching needs, or what publishing needs. */
export interface Check {
  /** What was tested, in a few words. */
  readonly name: string;
  /** `note`: something to know, that stops neither. */
  readonly result: "ok" | "note" | "problem";
  readonly detail: string;
  /** What to do about it. */
  readonly fix?: string;
}

/** What testing one connection or address found, or the place the user publishes to. */
export interface Troubleshooting {
  readonly location: string;
  readonly checks: readonly Check[];
}

/** What moving a connection to another address gives: the connections as they are now. */
export interface MovedConnection extends Connections {
  /** What was changed. Absent when there is a `question`. */
  readonly changed?: {
    /** The name of the directory of its copy. */
    readonly name: string;
    readonly publicKey: string;
    readonly from: string;
    readonly to: string;
  };
  /** Set when nothing was changed, because they do not say themselves that they publish there. `confirm` is a yes. */
  readonly question?: string;
}

/** What removing a connection gives: the connections left, and the one removed. */
export interface Disconnected extends Connections {
  readonly removed: {
    /** The name of the directory its copy was in. */
    readonly name: string;
    readonly publicKey: string;
    /** Whether its copy was deleted. False when there was none, or another connection uses its directory. */
    readonly copyRemoved: boolean;
    /** Set when deleting the copy failed. The copy is then a stray. */
    readonly copyProblem?: string;
  };
}

/** A file in a tree that is not what the format allows. */
export interface Problem {
  /** Relative to the directory the tree was looked for in, with `/` between parts. */
  readonly path: string;
  readonly reason: string;
  /** Set when the file is signed by its author, in a newer format than this code reads. */
  readonly newer?: true;
}

export interface VerifiedConnection {
  readonly view: ConnectionView;
  /** Items in their tree that verify. */
  readonly items: number;
  /** Files in their tree that fail, with paths relative to the connections directory. */
  readonly problems: readonly Problem[];
}

/** What verifying every file found, in your own tree and in each connection's. */
export interface Verified {
  readonly own: {
    /** Items in your tree that verify. */
    readonly items: number;
    /** Files that fail, and anything else that would stop a publish. */
    readonly problems: readonly string[];
  };
  readonly connections: readonly VerifiedConnection[];
  /** As in `Connections`. */
  readonly strays: readonly string[];
}

/** One file that differs from what is committed. */
export interface Change {
  /** Relative to the content repository. */
  readonly path: string;
  readonly kind: "new" | "changed" | "removed";
  /** What the file is, in words, such as `your profile`. */
  readonly what: string;
  /** Whether it is a private item, or was one before it was removed. */
  readonly private: boolean;
}

/**
 * Whether something of yours was published, as far as this computer knows.
 * With `maybe` it was in a publish that failed, and can have arrived all the
 * same: the host has not been asked.
 */
export type Sent = "no" | "yes" | "maybe";

/** One file that discarding would change. */
export interface Discarded extends Pick<Change, "path" | "what" | "private"> {
  /** `deleted`: it was never published. `undone`: it goes back to what is published. `back`: it was removed. */
  readonly becomes: "deleted" | "undone" | "back";
  /** Set when an earlier publish that failed had it. If that arrived, what it sent stays. */
  readonly unsure?: true;
}

/** A file that stops a publish and can be deleted from your tree. */
export interface Removable {
  /** What `problems` says about it. */
  readonly problem: string;
  /** An item has `item remove`, and an image has `file remove`, as has a sealed file: `path` then ends in `.sealed`. */
  readonly kind: "item" | "image";
  /** What that verb takes: `<public key>/<contentid>/<version>`, or the name of the image. */
  readonly ref: string;
  /** Relative to the repository, with `/` between parts. */
  readonly path: string;
  readonly sent: Sent;
}

/** What is saved in your content repository and not published yet. */
export interface PublishState {
  /**
   * Names exactly what a publish would send: the changes, with what is in
   * each file, and the newest commit. A publish takes it back as `shown`, and
   * refuses when it is another one by then.
   */
  readonly hash: string;
  /** Files that differ from what is committed. */
  readonly changes: readonly Change[];
  /** Commits not pushed yet. */
  readonly unpushed: number;
  /** How many of those changed a private item. One that changed something public too counts in both. */
  readonly unpushedPrivate: number;
  /** How many of those changed anything else, or nothing. */
  readonly unpushedPublic: number;
  /** Whether any of them changed the profile. It publishes itself, so an earlier publish of it failed. */
  readonly unpushedProfile: boolean;
  /** What discarding everything that is not published would change. */
  readonly discards: readonly Discarded[];
  /** What would stop a publish. A publish needs this to be empty. */
  readonly problems: readonly string[];
  /** Those of them that deleting one file puts right. Never a file that only needs a newer nntp2. */
  readonly removable: readonly Removable[];
  /** What to know before publishing, that does not stop it. */
  readonly warnings: readonly string[];
  /** How many of your own files are in an older version of the format. They work as they are. */
  readonly older: number;
  /** What changed in the format since the oldest of those, one sentence for each version. */
  readonly upgrades: readonly string[];
  /** Set while the user is moving: a publish then goes to both addresses. */
  readonly moving?: {
    readonly from: string;
    readonly to: string;
    /** Whether the old place lacks something that the new one has. A publish then has that to send, if nothing else. */
    readonly behind: boolean;
  };
  /**
   * Set while older copies of the site, with removed posts in them, could not be deleted at a host that takes a whole
   * site at once. A publish then has that to do, if nothing else.
   */
  readonly olderCopies?: true;
  /**
   * Set once, by the publish or the discard that brought it: when the user chose on another computer to publish, which
   * is not what held here until then.
   */
  readonly chosenElsewhere?: Publishes;
}

/** What removing a file in `files/` gives: what is not published now, and whether the file was. */
export interface RemovedFile extends PublishState {
  readonly sent: Sent;
}

/** What upgrading gives: what is not published now, and what the upgrade did. */
export interface Upgraded extends PublishState {
  readonly upgraded: {
    /** How many files were signed again. */
    readonly files: number;
    /** As `upgrades` was before. */
    readonly changes: readonly string[];
  };
}

/** One item as the reader shows it. */
export interface ItemView {
  /** `<public key>/<contentid>/<version>` of the version shown. */
  readonly key: string;
  /** The author's public key. */
  readonly author: string;
  /** What you call the author. See "Trust" in the README. */
  readonly name?: string;
  /** Whether you are the author. */
  readonly mine: boolean;
  /** When the earliest version you have was made, as the author claims. */
  readonly created: string;
  /** Whether the version shown is not the first. */
  readonly edited: boolean;
  readonly type: string;
  readonly title?: string;
  /** The body, when it can be shown as text. */
  readonly text?: string;
  /** The topics its author put it under. */
  readonly tags: readonly string[];
  /** The files it may show, by name. They are in the author's `files/`. */
  readonly files: readonly string[];
  /** What each link to an item in its text names, each item once. Absent when it has none. */
  readonly links?: readonly LinkView[];
  /** Set when only some people can read it. */
  readonly private?: PrivateView;
  /** Whether any version of it was published. Only on your own. */
  readonly sent?: Sent;
  /** Set when the author is a ghost: neither you nor a connection. It was found in their repository when you asked. */
  readonly ghost?: true;
  /** What the author of the post it was found under calls a ghost, when that person follows them. */
  readonly followed?: FollowerView;
}

/**
 * What a link in an item's text names, as the reader has it now: one of
 * `item`, `private` and `missing`, or both of the first two. See "Links to
 * items" in docs/format.md.
 */
export interface LinkView {
  /** `<public key>/<contentid>` of what it names. */
  readonly ref: string;
  /** The public key of its author, and what you call them if you have a name for them. */
  readonly author: string;
  readonly name?: string;
  readonly item?: LinkedItem;
  /**
   * Set when it is private. `item` is then there only when you can open it and
   * the item with the link is private too. Otherwise nothing else is said of it.
   */
  readonly private?: true;
  readonly missing?: MissingLink;
}

/** As much of an item as a link to it shows. */
export interface LinkedItem {
  readonly kind: "post" | "reply" | "vote" | "offer" | "event" | "message";
  /** When the earliest version you have was made, as its author claims. */
  readonly created: string;
  readonly title?: string;
  /** The first words of its text, without marks and images. */
  readonly start?: string;
  /** Set on a message that changes the title of its group: `start` is the new title. */
  readonly groupTitle?: true;
  /** Set when its author is a ghost, with who of your connections follows them. */
  readonly ghost?: true;
  readonly followed?: FollowerView;
  /** Set when only `item find` has read it. It is in no thread, so it cannot be opened. */
  readonly foundOnly?: true;
}

/** Why there is nothing to show for a link. */
export interface MissingLink {
  /** Whether you or a connection says where its author publishes, so that it can be fetched. */
  readonly located: boolean;
  /** Why the last `item find` did not find it. */
  readonly problem?: string;
}

/** What `item find` gives. */
export interface FoundItem {
  /** The item. Absent when it is private or was not found, which `link` says. */
  readonly item?: ItemView;
  /** What a link to it shows from now on. */
  readonly link: LinkView;
  readonly feed: Feed;
}

/** Someone you know whose profile has a `connection` line for a ghost, and what that line calls them. */
export interface FollowerView {
  /** The follower's public key, and what you call them. */
  readonly publicKey: string;
  readonly name?: string;
  /** What the line says the ghost calls themselves, and the name the follower gives them. */
  readonly handle?: string;
  readonly alias?: string;
  /** How well the follower says they know the ghost, when the line says a step. */
  readonly trust?: Trust;
  /** Since when the follower has followed the ghost, as the history of their profile says. Only `ghost list` gives it. */
  readonly since?: string;
}

/** Someone who can read a private item. */
export interface ReaderView {
  readonly publicKey: string;
  /** What you call them. For someone invited to a private event whom you do not follow, what someone you follow does. */
  readonly name?: string;
  /** Whether it is you. */
  readonly me: boolean;
}

/** Who can read a private item. Every name here is what its author says, and not proof. */
export interface PrivateView {
  /** Everyone but the author. */
  readonly to: readonly ReaderView[];
  /** Those a reply, a reaction or an edit of yours would not reach, because you do not have their encryption key. */
  readonly leftOut: readonly ReaderView[];
}

/** One emoji and who added it to one piece of content. */
export interface ReactionView {
  readonly emoji: string;
  /** How many people added it. Each person counts once. */
  readonly count: number;
  /** Whether you are one of them. */
  readonly mine: boolean;
  /** Who added it, by what you call them. Anyone with no name counts and is not listed. */
  readonly names: readonly string[];
  /** The public key of each person who added it. */
  readonly people: readonly string[];
}

/** Someone who acknowledged one piece of content. See "Acknowledgements" in docs/format.md. */
export interface AcknowledgementView {
  /** Who acknowledged it. */
  readonly publicKey: string;
  /** What you call them, if you have a name for them. */
  readonly name?: string;
  /** Whether it is you. */
  readonly mine: boolean;
  /** `<public key>/<contentid>/<version>` of the acknowledgement, which "Confirm" confirms. */
  readonly key: string;
  /** The version they acknowledged. */
  readonly version: number;
  /** Set when that version is earlier than the one shown. */
  readonly earlier?: true;
  /** Set when you have that version and its file is not the one they read: its author changed it in place. */
  readonly otherText?: true;
  /** Set when the author of the content confirmed it. */
  readonly confirmed?: true;
}

/** Someone who marked one piece of content as trustworthy: you or a connection. See "Trust marks" in docs/format.md. */
export interface TrustmarkView {
  /** Who marked it. */
  readonly publicKey: string;
  /** What you call them, if you have a name for them. */
  readonly name?: string;
  /** Whether it is you. */
  readonly mine: boolean;
  /** Set when the mark is for another text than the one shown: another version, or one that its author changed in place. */
  readonly otherText?: true;
}

/** Content that something here responds to, and that is not here. */
export interface MissingView {
  /** `<public key>/<contentid>` of the missing content. */
  readonly ref: string;
  /** The author's public key. */
  readonly author: string;
  /** What you call the author, if you have a name for them. */
  readonly name?: string;
  /**
   * Set when it is a stand-in: a reply by a ghost, placed in the thread that
   * the answers to it name, or what a ghost wrote at the top of a thread.
   */
  readonly ghost?: StandInView;
}

/** What is known about something missing by a ghost, which stands in a thread. See "Ghosts" in the README. */
export interface StandInView {
  /** Who of your connections follows its author, and as whom. Absent when none does. */
  readonly followed?: FollowerView;
  /** Whether any connection says where its author publishes, so that it can be looked for. */
  readonly located: boolean;
  /** Whether there may be more missing replies between it and the post. */
  readonly earlier: boolean;
  /** Set at the top of a thread that something of the user's is in. It may be a post or a reply: nobody can say. */
  readonly top?: true;
  /** Why the last lookup did not find it. */
  readonly problem?: string;
}

/** One piece of content, or a placeholder for it, with what responds to it. */
export interface ThreadView {
  /** The content. Absent when it is missing. */
  readonly item?: ItemView;
  /** Set instead of `item` when the content is missing. */
  readonly missing?: MissingView;
  /**
   * When this is a reply whose `ref` names a version of its parent other
   * than the one shown, that version.
   */
  readonly toVersion?: number;
  /** Replies, oldest first. At the greatest depth, each is followed by the replies to it. */
  readonly replies: readonly ThreadView[];
  /** Reactions, most added first. */
  readonly reactions: readonly ReactionView[];
  /** Who acknowledged it, each person once, the earliest first. Absent when nobody did. */
  readonly acknowledgements?: readonly AcknowledgementView[];
  /** Who marked it as trustworthy, each person once, the earliest first. Absent when nobody did. */
  readonly trustmarks?: readonly TrustmarkView[];
  /** Set when it is a motion: the vote on it as the user can count it. */
  readonly motion?: MotionView;
}

/** Someone who may vote on a motion. */
export interface VoterView {
  readonly publicKey: string;
  /** What you call them, if you have a name for them. */
  readonly name?: string;
  /** Whether it is you. */
  readonly me: boolean;
}

/** A vote, as the user can count it from what they have. See "Votes" in docs/format.md. */
export interface MotionView {
  /** `<public key>/<contentid>/1` of the motion. */
  readonly key: string;
  /** The question, and the text under it. */
  readonly title: string;
  readonly text: string;
  /** Each option in order, with how many votes count for it and whose. */
  readonly options: readonly { readonly text: string; readonly count: number; readonly voters: readonly VoterView[] }[];
  /** Whose votes count as abstaining. */
  readonly abstain: readonly VoterView[];
  /** Who may vote and has no vote that counts. */
  readonly notVoted: readonly VoterView[];
  /** How many may vote. */
  readonly voters: number;
  /** Who must vote for any option to win. */
  readonly required: readonly VoterView[];
  readonly closes: string;
  readonly quorum: number;
  readonly pass: number;
  /** Voting is over: at `closes`, or once everyone has voted. */
  readonly over: boolean;
  /** The option that wins, or leads while voting is open, counted from 1. */
  readonly wins?: number;
  /** The outcome in words, such as "Option 2, "Coffee" leads. 3 of 5 voted." */
  readonly outcome: string;
  /** Who signed the result that most signed, or the final one. */
  readonly signed: readonly VoterView[];
  /** How many signatures make a result final: more than half of the voters. */
  readonly finalAt: number;
  /** Whether more than half of the voters signed the same result. */
  readonly final: boolean;
  /** Who signed it, in words: "Signed by 2 of 5, final at 3." or "Final, signed by 4 of 5." Absent when nobody signed. */
  readonly signing?: string;
  /** What is odd about it, one sentence each, such as a vote that is not in the result. */
  readonly notes: readonly string[];
  /** Why the vote is broken, one sentence each. Absent when it is not. The count still stands. */
  readonly broken?: readonly string[];
  /** Whether the user may vote. When not, the count is only as far as their connections show it. */
  readonly voter: boolean;
  /** The user's own vote, when they have one. */
  readonly mine?: number | "abstain";
  /** What waits for the user: to vote, or to sign the result. */
  readonly todo?: "vote" | "sign";
  /** Only the voters can read it. */
  readonly private: boolean;
  /** Set when the motion was removed: the question is the one its results keep. */
  readonly gone?: true;
}

/** The motions the user can see, those that wait for them first. */
export interface Motions {
  readonly motions: readonly MotionView[];
}

/** A photo: one square picture with a caption, in the feed of pictures. See "Photos" in docs/format.md. */
export interface PhotoView {
  /** The item as any other. Its `created` is that of its first version, which the order goes by. */
  readonly item: ItemView;
  /** The name of the picture, in the author's `files/`. */
  readonly file: string;
  /** What the picture shows, as its author says. Empty when they said nothing. */
  readonly alt: string;
  /** The words under it, as text and not as Markdown, cut at 280 characters. */
  readonly caption: string;
  /** Who gave it a heart. It is there with a count of 0 when nobody did. */
  readonly hearts: ReactionView;
}

/** Who gave one answer, such as that they are interested in an offer. See "Answers" in docs/format.md. */
export interface AnsweredView {
  /** How many people are. Each person counts once. */
  readonly count: number;
  /** Whether you are one of them. */
  readonly mine: boolean;
  /** Who is, by what you call them. Anyone with no name counts and is not listed. */
  readonly names: readonly string[];
  /** The public key of each person who is. */
  readonly people: readonly string[];
}

/** An offer: a thing to give away or to lend, help, or something to teach. See "Offers" in docs/format.md. */
export interface OfferView {
  /** The item as any other. Its `created` is that of its first version, which the order goes by. */
  readonly item: ItemView;
  /** `give`, `lend`, `help` or `teach`, or another word, which is an offer of no particular kind. */
  readonly kind: string;
  /** How it stood when the feed was read: `ended` once its last day has passed, whatever else it says. */
  readonly state: "available" | "unavailable" | "ended";
  /** The moment from which it has ended, when it has one. */
  readonly until?: string;
  /** The replies to it, each with its own under it, the oldest first. */
  readonly replies: readonly ThreadView[];
  /** As in `ThreadView`. */
  readonly trustmarks?: readonly TrustmarkView[];
  /**
   * Whether its author reads you, as your copy of their profile says. Only then can they see that you are
   * interested, and only then can you message them. True on your own.
   */
  readonly readsYou: boolean;
  /** Who is interested, of you and the people you read. Only on a `help` or a `teach`. */
  readonly interested?: AnsweredView;
  /** The events of this offer that are not past, which its card calls dates, the soonest first, each as it is in `events`. Only on a `teach`. */
  readonly dates?: readonly EventView[];
}

/** What `offer list` gives. */
export interface Offers {
  readonly offers: readonly OfferView[];
}

/** An event: something that happens at a time, and who is coming. See "Events" in docs/format.md. */
export interface EventView {
  /** The item as any other. Its `created` is that of its first version. */
  readonly item: ItemView;
  /** When it starts, and when it is over if its author said so. */
  readonly when: string;
  readonly ends?: string;
  /** How it stood when the feed was read: `past` once its time has gone, also when it was cancelled. */
  readonly state: "coming" | "cancelled" | "past";
  /** The offer that it is attached to: `<public key>/<contentid>`, and its title when you have it. */
  readonly offer?: { readonly ref: string; readonly title?: string };
  /** The replies to it, each with its own under it, the oldest first. */
  readonly replies: readonly ThreadView[];
  /** As in `ThreadView`. */
  readonly trustmarks?: readonly TrustmarkView[];
  /**
   * Whether its author reads you, as your copy of their profile says. Only then can they see your answer, and
   * only then can you message them. True on your own.
   */
  readonly readsYou: boolean;
  /** Who gave each answer, of you and the people you read, or of everyone a private event is for. Each person is under one at most. */
  readonly yes: AnsweredView;
  readonly maybe: AnsweredView;
  readonly no: AnsweredView;
  /**
   * Only on a private event, as are the two after it: each of its people but you, in the order of their names. The
   * answers are then those of all its people, also of those you do not follow.
   */
  readonly invited?: readonly PersonView[];
  /** The public key of each of `invited` whose answer is not here. */
  readonly waiting?: readonly string[];
  /** What stops you from seeing every answer, or from reaching everyone with yours. */
  readonly warnings?: readonly string[];
}

/** What `event list` gives. */
export interface Events {
  readonly events: readonly EventView[];
}

/** The lists of a feed whose items can have a tag. */
export type TaggedKind = "threads" | "photos" | "offers" | "events";

/** A tag that something in the feed or a message has, with how many of each kind have it: those that its page shows. A reply counts for what it is under. */
export interface TagView extends Readonly<Record<TaggedKind | "messages", number>> {
  readonly tag: string;
  /** How many people wrote something in those that has it. */
  readonly people: number;
}

/** What `tag list` gives: the tag that the most people use first, and of those with as many, the one with the most of all kinds. */
export interface Tags {
  readonly tags: readonly TagView[];
}

/** The pages of the app that something in the feed can show on. */
export type FeedPage = "posts" | "votes" | "photos" | "offers" | "events";

/**
 * When the newest thing by each connection that shows on each page was made, by
 * their public key: a post, a reply, a vote, an answer or any other. An edit
 * was made when its version was. It is what the author claims.
 */
export type Newest = Readonly<Record<FeedPage, Readonly<Record<string, string>>>>;

export interface Feed {
  /**
   * Each post, or placeholder, with its replies under it, the latest activity first. No photo, no offer and no
   * event is in one.
   */
  readonly threads: readonly ThreadView[];
  /** Each photo by the user or a connection, the latest first. A heart does not move one. */
  readonly photos: readonly PhotoView[];
  /** Each offer by the user or a connection, also one that has ended, the latest first. Nothing moves one. */
  readonly offers: readonly OfferView[];
  /**
   * Each event by the user or a connection: those to come, the soonest first, and then those that are past, the
   * latest first.
   */
  readonly events: readonly EventView[];
  /**
   * By public key, each connection that answers ghosts, and how many ghosts
   * they answered in the last fetch that brought something from them: each person once.
   */
  readonly ghosts: Readonly<Record<string, { readonly latest: number }>>;
  /** Of the whole feed, also when only the threads with one tag are asked for. */
  readonly newest: Newest;
  /** By `<public key>/<contentid>`, each post that was checked for ghosts since this process started. */
  readonly checks?: Readonly<Record<string, GhostCheck>>;
  /** What you call each connection who publishes somewhere else now. Only `feed show` gives it, and only when there is one. */
  readonly moved?: readonly string[];
  /** How many messages have the tag that was asked for. Only `feed show` gives it, and only when there is one. */
  readonly messages?: number;
}

/** How a check of one post for replies from ghosts went. */
export interface GhostCheck {
  /** How many ghosts there were to read. */
  readonly of: number;
  /** How many of them could not be read. */
  readonly failed: number;
  /** How many replies of theirs are under the post. */
  readonly replies: number;
}

/** How many items answer someone, and when the first and the latest were made, as their author claims. */
export interface Answers {
  readonly count: number;
  readonly first?: string;
  readonly latest?: string;
}

/** A ghost: someone you do not follow, whom a connection answers or follows, or who answers that connection. */
export interface GhostView {
  readonly publicKey: string;
  /** What the connection's line for them says. Absent when there is none. */
  readonly line?: {
    readonly type: string;
    readonly location: string;
    readonly handle?: string;
    readonly alias?: string;
    /** How well the connection says they know them, when the line says a step. */
    readonly trust?: Trust;
    /** Since when the connection has followed them, as the history of the connection's profile says. */
    readonly since?: string;
  };
  /** Every other connection of yours that follows them. */
  readonly others: readonly FollowerView[];
  /** Whether any connection's line says where they publish, so that they can be previewed. */
  readonly located: boolean;
  /** The connection's answers to them. */
  readonly answered: Answers;
  /** Their answers to the connection, as far as their ghost copy has them. */
  readonly answers: Answers;
  /** What the connection answered, or a placeholder for it, with the answers under it. The latest activity is first. */
  readonly threads: readonly ThreadView[];
  /** The address their ghost copy was read from. Absent when there is no copy. */
  readonly copiedFrom?: string;
  /** Why they could not be read the last time this process tried. */
  readonly problem?: string;
}

/** The ghosts of one connection: those answered most recently first, then those who answer, then the rest. */
export interface Ghosts {
  readonly connection: { readonly publicKey: string; readonly name?: string };
  readonly ghosts: readonly GhostView[];
}

/** The public posts of one ghost, newest first. */
export interface GhostPosts {
  readonly publicKey: string;
  /** The address they were read from. */
  readonly location: string;
  readonly posts: readonly ItemView[];
}

/** How far a check for ghosts has got that runs now. */
export interface GhostProgress {
  readonly checked: number;
  readonly of: number;
}

/** Someone in a group or invited to a private event, other than the user. */
export interface PersonView {
  readonly publicKey: string;
  /** What you call them, if you have a name for them. */
  readonly name?: string;
  /** Who of your connections follows them, and as whom. Set only when you have no name for them. */
  readonly followed?: FollowerView;
  /** Whether they are a connection of yours. */
  readonly connection: boolean;
  /** Where they are read, when they are not a connection. */
  readonly location?: string;
}

/** One message in a group. */
export interface MessageView {
  /** `<public key>/<contentid>/<version>` of the version shown. */
  readonly key: string;
  /** The author's public key. */
  readonly author: string;
  readonly mine: boolean;
  /** When the earliest version you have was made, as the author claims. It is the message's place in the list. */
  readonly created: string;
  readonly edited: boolean;
  /** When the version shown was made, as the author claims. Absent when that is `created`. */
  readonly updated?: string;
  /** Markdown. */
  readonly text: string;
  /** What each link to an item in it names, each item once. Absent when it has none. */
  readonly links?: readonly LinkView[];
  /** The topics its author put it under. Always empty on one that changes the title of the group. */
  readonly tags: readonly string[];
  /** Set on a message that changes the title of the group: the new title, which is its `text` too. */
  readonly groupTitle?: string;
  /** Set when it has something that this version of nntp2 does not show. `PARTLY_NOTE` in src/message.ts says so. */
  readonly partly?: true;
  /** Set on one of yours that you have not published, or whose last edit you have not. */
  readonly unpublished?: true;
  /** Whether any version of it was published. Only on your own. */
  readonly sent?: Sent;
}

/** Everyone that some messages are between. See "Messages" in docs/format.md. */
export interface GroupView {
  /** Made from the public keys of everyone in it. It is never published. */
  readonly id: string;
  /** Everyone in it but the user, in the order of their names. */
  readonly people: readonly PersonView[];
  /** The title that its messages give it, by whoever wrote it. Absent when it has none. */
  readonly title?: string;
  /** False when the user stopped reading it. There are then no messages here. */
  readonly reading: boolean;
  /** The oldest first. */
  readonly messages: readonly MessageView[];
  /** What stops the user from seeing or sending everything in it. */
  readonly warnings: readonly string[];
}

/** Every group that the user can see. */
export interface Groups {
  /** The one with the latest message first. */
  readonly groups: readonly GroupView[];
}

/** What stopping a group, or reading it again, gives. */
export interface ChosenGroups extends Groups {
  /** What was wrong with the private memory, which keeps the choice. */
  readonly memoryProblem?: string;
}

/** What a search can be narrowed to. A type that this code does not know is a post. */
export type SearchKind = "post" | "reply" | "offer" | "event" | "photo" | "message";

/** One thing that a search found. */
export interface SearchResult {
  readonly kind: SearchKind;
  /** `<public key>/<contentid>/<version>` of the version shown. */
  readonly key: string;
  /** The author's public key. */
  readonly author: string;
  /** What you call the author, if you have a name for them. */
  readonly name?: string;
  readonly mine: boolean;
  /** When the earliest version you have was made, as the author claims. */
  readonly created: string;
  /** Set when only some people can read it, as with every message. */
  readonly private?: true;
  readonly title?: string;
  /** The id of the group that a message is in, where it opens. */
  readonly group?: string;
  /** A part of its text on one line, around the first match, or its start. Empty when it has no text. */
  readonly line: string;
  /** Where in `line` each match starts and ends. */
  readonly marks: readonly (readonly [start: number, end: number])[];
}

/** What a search found. */
export interface SearchResults {
  /** The latest first. */
  readonly results: readonly SearchResult[];
  /** How many matched, with those that are not in `results`. */
  readonly found: number;
}

/** What sending a message gives. */
export interface SentMessage extends Groups {
  /** `<public key>/<contentid>/<version>` of the message. */
  readonly key: string;
  /** The id of the group it is in. */
  readonly group: string;
  /** Whether it is the first in its group that the user can see. */
  readonly started: boolean;
  /** What to know about answers to it, and about who can open what it links to, one sentence each. */
  readonly notes?: readonly string[];
}

/** What changing the title of a group gives. */
export interface TitledGroup extends Groups {
  /** `<public key>/<contentid>/<version>` of the message that says so. */
  readonly key: string;
  /** The id of the group. */
  readonly group: string;
  /** What to know about answers to it, one sentence each. */
  readonly notes?: readonly string[];
}

/**
 * What removing an item gives. `groups` is there when it was a message, and
 * `notes` when it was a motion: the votes on it stay.
 */
export type RemovedItem = Feed &
  Partial<Groups> & {
    readonly sent: Sent;
    readonly notes?: readonly string[];
    /** Set when nothing was removed, because the user has to be asked first. `confirm` is a yes. */
    readonly question?: string;
  };

/** What reading the voters of motions gives. With a `question`, nothing was read, and `confirm` is a yes. */
export interface PulledVoters {
  readonly question?: string;
  /** Each voter who is not a connection and was to be read, with why they could not be. */
  readonly people: readonly { readonly publicKey: string; readonly name: string; readonly problem?: string }[];
}

/** What voting gives. There is no `key` when the user had voted the same already, and nothing was written. */
export interface Voted {
  readonly key?: string;
  readonly feed: Feed;
  /** What to know about who can read it. Only on a private vote. */
  readonly notes?: readonly string[];
}

/**
 * What signing a result gives. With a `question`, nothing was signed: it
 * shows the result, and `shown` is what to sign it with. Without one and
 * without a `key`, the user had signed this result already.
 */
export interface SignedResult {
  /** The hash of the result: give it back as `shown`. */
  readonly shown: string;
  /** The outcome in words. */
  readonly outcome: string;
  /** Each vote in it, sorted by key. */
  readonly votes: readonly { readonly publicKey: string; readonly name: string; readonly choice: number | "abstain" }[];
  readonly question?: string;
  readonly key?: string;
  readonly feed?: Feed;
}

/** What signing an item gives. */
export interface Signed {
  /** `<public key>/<contentid>/<version>` of the new item. */
  readonly key: string;
  readonly feed: Feed;
  /** What to know about who can read it, one sentence each. Only on a private item. */
  readonly notes?: readonly string[];
  /** Only after an edit of a message. */
  readonly groups?: readonly GroupView[];
}

/** What reacting gives. There is no `key` when you already had that emoji there, and nothing was written. */
export type Reacted = Partial<Pick<Signed, "key">> & Pick<Signed, "feed" | "notes">;

/** What acknowledging gives. There is no `key` when you had already acknowledged or confirmed that version. */
export type Acknowledged = Reacted;

/** What taking an acknowledgement back gives. `confirmed` is set when one that was removed had been confirmed. */
export interface Unacknowledged extends Unreacted {
  readonly confirmed?: true;
}

/** What marking something as trustworthy gives. There is no `key` when you had already marked that text. */
export type Marked = Reacted;

/** What taking a trust mark back gives. */
export type Unmarked = Unreacted;

/** What taking a reaction back gives: the feed, how many reactions were removed, and whether one was published. */
export interface Unreacted extends Feed {
  readonly removed: number;
  readonly sent: Sent;
}

/** A commit of the code that this copy does not have yet. */
export interface UpdateView {
  readonly commit: string;
  /** The first line of what its author wrote about it. */
  readonly subject: string;
  readonly date: string;
}

/** This copy of the code, and what is new at `origin`, as last fetched. */
export interface AppState {
  /** The checkout, for the commands that are shown. */
  readonly root: string;
  /** What `commands` are written for. */
  readonly shell: Shell;
  /** Where updates come from, without any password in it. */
  readonly origin?: string;
  /** The number of the release that this copy has. A change can reach `main` without a new one. */
  readonly version?: string;
  /** What is checked out, when that is not `main`: the number is then that of the last release in it. */
  readonly branch?: string;
  /** What is checked out, and when that was committed. Absent when the code is not in a git repository. */
  readonly commit?: string;
  readonly date?: string;
  /** When `origin` was last asked. */
  readonly checkedAt?: string;
  /** The commits to come, newest first, without merge commits. */
  readonly updates: readonly UpdateView[];
  /** The commit to give `app update`. Absent when there is nothing new. */
  readonly target?: string;
  /** Why the app cannot update this copy, in a sentence or two. */
  readonly blocked?: string;
  /** Set when this copy does not follow `main`: it is on something else, or has commits of its own. */
  readonly apart?: true;
  /** What to run in a terminal instead, starting with `cd`. Empty when no command would put it right. */
  readonly commands: readonly string[];
}

/** The server that answers, and not the copy of the code it runs from. */
export interface ServerState {
  readonly startedAt: string;
  /** Whether the code on disk is no longer what this server started from. */
  readonly stale: boolean;
  /** Set when it is, and the app cannot start itself again: why, and what to run in a terminal instead. */
  readonly blocked?: { readonly why: string; readonly commands: readonly string[] };
}
