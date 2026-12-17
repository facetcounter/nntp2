/** The user's connections, and the copies of their repositories. */
import {
  connect,
  ConnectError,
  type ConnectRequest,
  disconnect,
  DisconnectError,
  findConnections,
  listConnections,
  moveConnection,
  type MoveRequest,
  refreshConnections,
} from "../connections.ts";
import { deleteCopy } from "../copies.ts";
import { readingAddress } from "../githubaddress.ts";
import { GitHubError } from "../github.ts";
import { dirName } from "../profile.ts";
import { troubleshoot } from "../troubleshoot.ts";
import type { Connections, Disconnected, FoundConnections, MovedConnection, Troubleshooting } from "../views.ts";
import { flagField, nothing, onlyFields, trimmedField } from "./input.ts";
import { defineVerb, type Paths, publishedUser, readyUser, Refused, refusing } from "./verb.ts";

async function list(paths: Paths): Promise<Connections> {
  return listConnections(paths.connectionsDir, (await readyUser(paths)).profile.connections);
}

export const connectionList = defineVerb<void, Connections>({
  thing: "connection",
  action: "list",
  changes: false,
  input: nothing,
  run: list,
});

export const connectionFind = defineVerb<{ who: string }, FoundConnections>({
  thing: "connection",
  action: "find",
  changes: false,
  network: true,
  input(given) {
    onlyFields(given, "who");
    const who = trimmedField(given, "who");
    if (who === undefined) throw new Refused("give a GitHub username, or the address of their repository");
    return { who };
  },
  async run(paths, { who }) {
    const { profile } = await readyUser(paths);
    return refusing(findConnections(profile, who, paths.branch), ConnectError, GitHubError);
  },
});

/** The new connection is the last in the list. */
export const connectionCreate = defineVerb<ConnectRequest, Connections>({
  thing: "connection",
  action: "create",
  changes: true,
  publishes: "profile",
  input(given) {
    onlyFields(given, "location", "alias", "key");
    const location = trimmedField(given, "location");
    const alias = trimmedField(given, "alias");
    const key = trimmedField(given, "key");
    if (location === undefined) throw new Refused("give the location of their content repository");
    return {
      location: readingAddress(location),
      ...(alias === undefined ? {} : { alias }),
      ...(key === undefined ? {} : { key }),
    };
  },
  async run(paths, request) {
    const { identity } = await publishedUser(paths);
    const added = await refusing(
      connect(paths.meDir, identity, paths.connectionsDir, request, paths.branch),
      ConnectError,
    );
    if (paths.ghostsDir !== undefined) await deleteCopy(paths.ghostsDir, added.connection.publicKey);
    const { connections, strays } = await list(paths);
    // Put last here: another one can have been added since, and the user checks the key of this one.
    const others = connections.filter((c) => c.connection.publicKey !== added.connection.publicKey);
    return { connections: [...others, added], strays };
  },
});

export const connectionRemove = defineVerb<{ name: string }, Disconnected>({
  thing: "connection",
  action: "remove",
  changes: true,
  publishes: "profile",
  input(given) {
    const name = trimmedField(given, "name");
    if (name === undefined) throw new Refused("give the name or the public key of the connection to remove");
    return { name };
  },
  async run(paths, { name }) {
    const { identity } = await publishedUser(paths);
    const { connection, ...copy } = await refusing(
      disconnect(paths.meDir, identity, paths.connectionsDir, name),
      DisconnectError,
    );
    return {
      ...(await list(paths)),
      removed: { name: dirName(connection), publicKey: connection.publicKey, ...copy },
    };
  },
});

/** Reads a connection at another address. Uses the network, at that address alone. */
export const connectionMove = defineVerb<MoveRequest, MovedConnection>({
  thing: "connection",
  action: "move",
  changes: true,
  publishes: "profile",
  input(given) {
    onlyFields(given, "name", "location", "confirm");
    const name = trimmedField(given, "name");
    const location = trimmedField(given, "location");
    if (name === undefined) throw new Refused("give the name or the public key of the connection that moved");
    return {
      name,
      ...(location === undefined ? {} : { location: readingAddress(location) }),
      confirm: flagField(given, "confirm"),
    };
  },
  async run(paths, request) {
    const { identity } = await publishedUser(paths);
    const done = await refusing(
      moveConnection(paths.meDir, identity, paths.connectionsDir, request, paths.branch),
      ConnectError,
    );
    return { ...(await list(paths)), ...done };
  },
});

export const connectionPull = defineVerb<void, Connections>({
  thing: "connection",
  action: "pull",
  changes: true,
  publishes: "nothing",
  input: (given) => onlyFields(given),
  async run(paths) {
    const { profile } = await readyUser(paths);
    return refreshConnections(paths.connectionsDir, profile.connections, paths.branch);
  },
});

export const connectionTroubleshoot = defineVerb<{ who: string }, Troubleshooting>({
  thing: "connection",
  action: "troubleshoot",
  changes: false,
  network: true,
  input(given) {
    const who = trimmedField(given, "who");
    if (who === undefined) throw new Refused("give the name or the public key of a connection, or an address");
    return { who };
  },
  async run(paths, { who }) {
    const { profile } = await readyUser(paths);
    const connection = profile.connections.find(
      (c) => c.publicKey === who || dirName(c).toLowerCase() === who.toLowerCase(),
    );
    const location = connection?.location ?? readingAddress(who);
    if (connection === undefined && !/[/:]/.test(location)) {
      throw new Refused(`you have no connection called ${who}, and it is not an address`);
    }
    return troubleshoot(paths.connectionsDir, location, {
      ...(connection === undefined ? {} : { connection, connections: profile.connections }),
      ...(paths.branch === undefined ? {} : { branch: paths.branch }),
    });
  },
});
