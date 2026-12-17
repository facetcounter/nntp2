import assert from "node:assert/strict";
import { test } from "node:test";
import { formatConnectionLine, lineField, lineProblem, setLineField, withoutTrust } from "../src/connectionline.ts";
import { parseConnection, readProfile, writeProfile } from "../src/profile.ts";
import { loadIdentity } from "../src/keys.ts";

const key = "ab".repeat(32);
const location = "git@github.com:facetcounter/philLapsley-nntp2.git";
const full = `connection: key=${key} type=pull location=${location} handle=philLapsley alias=phil`;

test("a connection line is the line a profile holds", async () => {
  const connection = { publicKey: key, type: "pull", location, handle: "philLapsley", others: [] };
  const line = formatConnectionLine(connection);
  const file = await writeProfile(await loadIdentity("cd".repeat(32)), {
    handle: "brianKantor",
    connections: [connection],
  });
  assert.ok(new TextDecoder().decode(file).split("\n").includes(line));
  assert.deepEqual((await readProfile(file)).connections, [connection]);
  assert.equal(lineProblem(line), undefined);
});

test("a field is read from a line with or without its header name", () => {
  assert.equal(lineField(full, "key"), key);
  assert.equal(lineField(full, "location"), location);
  assert.equal(lineField(full.replace("connection: ", ""), "alias"), "phil");
  assert.equal(lineField(`\n ${full} \n`, "alias"), "phil", "spaces and newlines from a paste");
  assert.equal(lineField("", "key"), "");
  assert.equal(
    lineField(`location=https://x.example/?a=b`, "location"),
    "https://x.example/?a=b",
    "splits at the first =",
  );
});

test("building a line field by field, in any order, gives the line a profile holds", () => {
  let line = setLineField("", "alias", "phil");
  assert.equal(line, "connection: type=pull alias=phil");
  line = setLineField(line, "location", location);
  line = setLineField(line, "key", key);
  assert.equal(line, `connection: key=${key} type=pull location=${location} alias=phil`);
  assert.equal(parseConnection(line.slice("connection: ".length))?.alias, "phil");
});

test("changing one field keeps the others, and fields this code does not know", () => {
  const newer = `${full} since=2027`;
  assert.equal(setLineField(newer, "alias", "pl"), newer.replace("alias=phil", "alias=pl"));
  assert.equal(setLineField(newer, "alias", ""), newer.replace(" alias=phil", ""));
  assert.equal(
    setLineField(newer.replace("type=pull", "type=newkind"), "alias", "phil"),
    newer.replace("type=pull", "type=newkind"),
  );
});

test("emptying every field empties the line, and spaces cannot start a new field", () => {
  assert.equal(setLineField(setLineField("", "key", key), "key", " "), "");
  assert.equal(setLineField("", "location", " a b=c "), "connection: type=pull location=ab=c");
});

test("a line says what is wrong with it", () => {
  assert.equal(lineProblem(""), undefined);
  assert.equal(lineProblem(`connection: type=pull location=${location}`), undefined, "the key is optional");
  assert.match(lineProblem(`nntp2 connection create ${location}`)!, /"nntp2" is not a field/);
  assert.match(lineProblem(`${full} alias=other`)!, /"alias" is there twice/);
  assert.match(lineProblem("connection: location=")!, /"location" has no value/);
  assert.match(lineProblem("connection: key=abc")!, /public key/);
  assert.match(lineProblem("connection: alias=../x")!, /alias/);
});

test("trust is taken out of a line that was typed or pasted, and nothing else is changed", () => {
  assert.equal(withoutTrust(`${full} trust=5`), full);
  assert.equal(withoutTrust(`connection: trust=5  key=${key}`), `connection: key=${key}`);
  assert.equal(withoutTrust("trust=1 type=pull"), " type=pull");
  assert.equal(withoutTrust(`${full}  `), `${full}  `, "with none, it is as it was");
  assert.equal(withoutTrust(`${full} untrust=5`), `${full} untrust=5`);
});
