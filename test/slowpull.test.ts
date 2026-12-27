/** What `connection pull` gives when the user changes their connections while it still fetches. */
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import {
  connectionCreate,
  connectionEdit,
  connectionList,
  connectionPull,
  connectionRemove,
} from "../src/verbs/connection.ts";
import { loadKeyFile } from "../src/own/keyfile.ts";
import { memoryPath } from "../src/own/memory.ts";
import type { Connections } from "../src/views.ts";
import { follow, line, run } from "./ghosthelpers.ts";
import { publishedUser, publishProfile, serveGit, setUpUser, tempDir } from "./helpers.ts";

/** A user who follows Phil, at a host that answers nothing from `hold` until `release`. */
async function slowFetch(t: TestContext) {
  const [phil, brian, me] = await Promise.all([
    publishedUser("philLapsley"),
    publishedUser("brianKantor"),
    setUpUser("facetcounter-test"),
  ]);
  let held: { readonly asked: () => void; readonly answer: Promise<boolean> } | undefined;
  const server = http.createServer((req, res) => {
    void (async () => {
      held?.asked();
      if ((await held?.answer) ?? true) serveGit(path.dirname(phil.url), req, res);
      else res.writeHead(500).end();
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const paths = { meDir: me.me, keyFile: me.keyFile, connectionsDir: tempDir("connections") };
  const { port } = server.address() as AddressInfo;
  await run(connectionCreate, paths, {
    location: `http://127.0.0.1:${port}/${path.basename(phil.url)}`,
    alias: "phil",
  });
  return {
    phil,
    brian,
    paths,
    /** Fetches, does `meanwhile` while the host holds its answer, and then has it answer, or fail. */
    pullWhile: async (meanwhile: () => Promise<unknown>, answers = true): Promise<Connections> => {
      const [asked, answer] = [Promise.withResolvers<void>(), Promise.withResolvers<boolean>()];
      held = { asked: asked.resolve, answer: answer.promise };
      const pulling = run(connectionPull, paths);
      try {
        await Promise.race([asked.promise, pulling.then(() => assert.fail("the fetch did not wait"))]);
        await meanwhile();
      } finally {
        answer.resolve(answers);
      }
      return pulling;
    },
  };
}

test("a connection that is added during a fetch is in what the fetch lists, and is no stray", async (t) => {
  const { brian, paths, pullWhile } = await slowFetch(t);
  const listed = await pullWhile(() => run(connectionCreate, paths, { location: brian.url, alias: "brian" }));
  assert.deepEqual(
    listed.connections.map((c) => [c.dir, c.cloned, c.warnings]),
    [
      ["phil", true, []],
      ["brian", true, []],
    ],
  );
  assert.deepEqual(listed.strays, []);
  assert.equal(listed.memoryProblem, undefined);
  assert.deepEqual(listed, await run(connectionList, paths));
});

test("what the fetch found out about someone it could not reach stays when another one is added", async (t) => {
  const { phil, brian, paths, pullWhile } = await slowFetch(t);
  await follow(brian, "brianKantor", [line(phil)]);
  await run(connectionCreate, paths, { location: brian.url, alias: "brian" });
  const other = await publishedUser("facetcounter-test");
  const add = () => run(connectionCreate, paths, { location: other.url, alias: "other" });
  const { connections, strays } = await pullWhile(add, false);
  assert.deepEqual(
    connections.map((c) => [c.dir, c.unreachable]),
    [
      ["phil", true],
      ["brian", undefined],
      ["other", undefined],
    ],
  );
  assert.match(connections[0]!.warnings[0]!, /^could not fetch: /);
  assert.deepEqual(
    connections[0]!.elsewhere?.map((e) => e.location),
    [phil.url],
  );
  assert.deepEqual(strays, []);
});

test("a connection that is changed or removed during a fetch is listed as it is at the end", async (t) => {
  const { paths, pullWhile } = await slowFetch(t);
  const edited = await pullWhile(() => run(connectionEdit, paths, { name: "phil", trust: 4 }), false);
  assert.deepEqual(
    edited.connections.map((c) => [c.connection.trust, c.unreachable]),
    [["4", true]],
  );
  const removed = await pullWhile(() => run(connectionRemove, paths, { name: "phil" }));
  assert.deepEqual(removed.connections, []);
});

test("what is wrong with the private memory is still said when a connection changes during a fetch", async (t) => {
  const { phil, brian, paths, pullWhile } = await slowFetch(t);
  const { publicKey } = await loadKeyFile(paths.keyFile);
  // So that the fetch has something to note.
  await publishProfile(phil, "philLapsley", "new");
  const listed = await pullWhile(async () => {
    await run(connectionCreate, paths, { location: brian.url, alias: "brian" });
    // After that, which writes the memory too.
    fs.writeFileSync(path.join(paths.meDir, memoryPath(publicKey)), "x");
  });
  assert.equal(listed.connections.length, 2);
  assert.match(listed.memoryProblem!, /not signed by you/);
});
