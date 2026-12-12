/**
 * What the tool reports about a user and their connections. Types only, with no
 * Node code, so the local app's front end can share them.
 */
import type { Connection, Profile } from "./profile.ts";

/** How far a user has got with setting up their content repository. */
export type Stage = "no-repo" | "no-key" | "no-profile" | "ready";

export interface Status {
  readonly stage: Stage;
  readonly meDir: string;
  readonly keyFile: string;
  readonly publicKey?: string;
  readonly profile?: Profile;
  /** Where the content repository publishes: its `origin` URL, if it has one. */
  readonly location?: string;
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
  /** Their verified profile, if the copy has one for this public key. */
  readonly profile?: Profile;
  readonly warnings: readonly string[];
}

export interface Connections {
  readonly connections: readonly ConnectionView[];
  /**
   * Names in the connections directory that no connection in your profile
   * accounts for. Nothing is read from them, and the next fetch deletes them.
   */
  readonly strays: readonly string[];
}

/** One file that differs from what is committed. */
export interface Change {
  /** Relative to the content repository. */
  readonly path: string;
  readonly kind: "new" | "changed" | "removed";
  /** What the file is, in words, such as `your profile`. */
  readonly what: string;
}

/** What is saved in your content repository and not published yet. */
export interface PublishState {
  /** Files that differ from what is committed. */
  readonly changes: readonly Change[];
  /** Commits not pushed yet. */
  readonly unpushed: number;
  /** What would stop a publish. A publish needs this to be empty. */
  readonly problems: readonly string[];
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
}

/** Content that something here responds to, and that is not here. */
export interface MissingView {
  /** `<public key>/<contentid>` of the missing content. */
  readonly ref: string;
  /** The author's public key. */
  readonly author: string;
  /** What you call the author, if you have a name for them. */
  readonly name?: string;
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
  /** Replies, oldest first. */
  readonly replies: readonly ThreadView[];
  /** Reactions, most added first. */
  readonly reactions: readonly ReactionView[];
}

export interface Feed {
  /** Each post, or placeholder, with its replies under it, newest first. */
  readonly threads: readonly ThreadView[];
}
