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
   * accounts for. Nothing is read from them.
   */
  readonly strays: readonly string[];
}

/** What is saved in your content repository and not published yet. */
export interface PublishState {
  /** Paths, relative to the content repository, changed and not committed. */
  readonly changes: readonly string[];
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

export interface Feed {
  /** Items with no `ref`, newest first. */
  readonly posts: readonly ItemView[];
}
