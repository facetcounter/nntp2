/** The user's connections, and the copies of their repositories. */
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { answersBetween } from "../answers.ts";
import {
  connect,
  ConnectError,
  type ConnectRequest,
  disconnect,
  DisconnectError,
  findConnections,
  listConnections,
  moveConnection,
  noteFirstCopy,
  type MoveRequest,
  refreshConnections,
  withBrought,
} from "../connections.ts";
import { deleteCopy } from "../copies.ts";
import { readingAddress } from "../githubaddress.ts";
import { GitHubError } from "../hosts/github.ts";
import { CannotEdit, editOwnConnection } from "../own/profile.ts";
import { connectionsCalled, dirName, type Trust, trustOf } from "../profile.ts";
import { encryptionOf } from "../seal.ts";
import { followedSince } from "../since.ts";
import { readTrees } from "../tree.ts";
import { troubleshoot } from "../troubleshoot.ts";
import type {
  ConnectionDetails,
  Connections,
  Disconnected,
  FoundConnections,
  MovedConnection,
  Troubleshooting,
} from "../views.ts";
import { flagField, nothing, onlyFields, trimmedField, trustField } from "./input.ts";
import { defineVerb, NotFound, type Paths, publishedUser, readyUser, Refused, refusing } from "./verb.ts";

async function list(paths: Paths): Promise<Connections> {
  const { identity, profile } = await readyUser(paths);
  return withBrought(await listConnections(paths.connectionsDir, profile.connections), {
    meDir: paths.meDir,
    identity,
  });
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
/** What is known about one connection, with no network. Apart from `connection list`, which must stay quick. */
export const connectionShow = defineVerb<{ name: string }, ConnectionDetails>({
  thing: "connection",
  action: "show",
  changes: false,
  input(given) {
    onlyFields(given, "name");
    const name = trimmedField(given, "name");
    if (name === undefined) throw new Refused("give the name or the public key of a connection");
    return { name };
  },
  async run(paths, { name }) {
    const { identity, profile } = await readyUser(paths);
    const found = connectionsCalled(profile.connections, name);
    if (found.length === 0) throw new NotFound(`you have no connection called ${name}`);
    if (found.length > 1) throw new Refused(`${found.length} connections are called ${name}. Give a public key.`);
    const me = profile.publicKey;
    const line = found[0]!;
    const user = { meDir: paths.meDir, identity };
    const [view] = (await withBrought(await listConnections(paths.connectionsDir, [line]), user)).connections;
    const items = await readTrees(paths.meDir, me, paths.connectionsDir, [line], await encryptionOf(identity));
    const since = (await followedSince(paths.meDir, me)).get(line.publicKey);
    const theirs = view!.profile?.connections.find((c) => c.publicKey === me);
    const theirSince =
      theirs && (await followedSince(path.join(paths.connectionsDir, view!.dir), line.publicKey)).get(me);
    const trust = theirs && trustOf(theirs);
    return {
      connection: view!,
      ...(since === undefined ? {} : { since }),
      ...(view!.profile === undefined
        ? {}
        : {
            theirs: {
              follows: theirs !== undefined,
              ...(trust === undefined ? {} : { trust }),
              ...(theirSince === undefined ? {} : { since: theirSince }),
            },
          }),
      answered: answersBetween(items, me, line.publicKey),
      answers: answersBetween(items, line.publicKey, me),
    };
  },
});

export const connectionCreate = defineVerb<ConnectRequest, Connections>({
  thing: "connection",
  action: "create",
  changes: true,
  publishes: "profile",
  input(given) {
    onlyFields(given, "location", "alias", "key", "trust");
    const location = trimmedField(given, "location");
    const alias = trimmedField(given, "alias");
    const key = trimmedField(given, "key");
    const trust = trustField(given);
    if (location === undefined) throw new Refused("give the location of their content repository");
    return {
      location: readingAddress(location),
      ...(alias === undefined ? {} : { alias }),
      ...(key === undefined ? {} : { key }),
      ...(trust === undefined ? {} : { trust }),
    };
  },
  async run(paths, request) {
    const { identity } = await publishedUser(paths);
    const at = new Date().toISOString();
    const added = await refusing(
      connect(paths.meDir, identity, paths.connectionsDir, request, paths.branch),
      ConnectError,
    );
    if (paths.ghostsDir !== undefined) await deleteCopy(paths.ghostsDir, added.connection.publicKey);
    const user = { meDir: paths.meDir, identity };
    const memoryProblem = await noteFirstCopy(user, paths.connectionsDir, added.connection, at);
    const { connections, strays } = await listConnections(
      paths.connectionsDir,
      (await readyUser(paths)).profile.connections,
    );
    // Put last here: another one can have been added since, and the user checks the key of this one.
    const others = connections.filter((c) => c.connection.publicKey !== added.connection.publicKey);
    const listed = { connections: [...others, added], strays };
    return withBrought({ ...listed, ...(memoryProblem === undefined ? {} : { memoryProblem }) }, user);
  },
});

/** Changes how far the user says they know and trust a connection. The line keeps its place and its other fields. */
export const connectionEdit = defineVerb<{ name: string; trust: Trust | null }, Connections>({
  thing: "connection",
  action: "edit",
  changes: true,
  publishes: "profile",
  input(given) {
    onlyFields(given, "name", "trust");
    const name = trimmedField(given, "name");
    if (name === undefined) throw new Refused("give the name or the public key of the connection to edit");
    const trust = trustField(given, true);
    if (trust === undefined) throw new Refused('give "trust": a whole number from 1 to 5, or null to take it out');
    return { name, trust };
  },
  async run(paths, { name, trust }) {
    const { identity } = await publishedUser(paths);
    const profile = await refusing(editOwnConnection(paths.meDir, identity, name, trust), CannotEdit);
    const user = { meDir: paths.meDir, identity };
    return withBrought(await listConnections(paths.connectionsDir, profile.connections), user);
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
    const { connection, memoryProblem, ...copy } = await refusing(
      disconnect(paths.meDir, identity, paths.connectionsDir, name),
      DisconnectError,
    );
    return {
      ...(await list(paths)),
      ...(memoryProblem === undefined ? {} : { memoryProblem }),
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
    const { identity, profile } = await readyUser(paths);
    let lines = profile.connections;
    const user = { meDir: paths.meDir, identity };
    const fetched = await refreshConnections(paths.connectionsDir, lines, paths.branch, user);
    let listed = fetched;
    // A fetch and a list both take time and hold no lock, so the user can have changed the lines meanwhile.
    for (;;) {
      const now = (await readyUser(paths)).profile.connections;
      if (isDeepStrictEqual(now, lines)) return withBrought(listed, user);
      lines = now;
      listed = withUnreached(await listConnections(paths.connectionsDir, lines), fetched);
    }
  },
});

/** `listed`, with what only the fetch knows: whom it could not reach at the address that is still in their line. */
function withUnreached(listed: Connections, fetched: Connections): Connections {
  const missed = fetched.connections.filter((c) => c.unreachable);
  const connections = listed.connections.map((c) => {
    const then = missed.find(
      ({ dir, connection: { publicKey, location } }) =>
        dir === c.dir && publicKey === c.connection.publicKey && location === c.connection.location,
    );
    return then === undefined ? c : { ...then, connection: c.connection };
  });
  const { memoryProblem } = fetched;
  return { ...listed, ...(memoryProblem === undefined ? {} : { memoryProblem }), connections };
}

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
