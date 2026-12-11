#!/usr/bin/env node
/** The nntp2 command. */
import { parseArgs } from "node:util";
import { config } from "./config.ts";
import { HANDLE, type Profile } from "./profile.ts";
import { createKeyFile, loadKeyFile, readOwnProfile, writeOwnProfile } from "./store.ts";

const USAGE = `usage:
  nntp2 keygen                                  create an identity
  nntp2 profile [--handle <h>] [--bio <text>]   show your profile, or change and sign it`;

async function keygen(args: string[]): Promise<void> {
  parseArgs({ args, options: {}, allowPositionals: false });
  const identity = await createKeyFile(config.meDir, config.keyFile);
  console.log(`Created ${config.keyFile}. Keep it safe: it is your identity, and nothing can recover it.`);
  console.log(`Your userid: ${identity.userid}`);
}

async function profile(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: { handle: { type: "string" }, bio: { type: "string" } },
    allowPositionals: false,
  });
  const identity = await loadKeyFile(config.keyFile);
  const current = await readOwnProfile(config.meDir, identity.userid);

  if (values.handle === undefined && values.bio === undefined) {
    if (current === undefined) {
      console.log(`userid: ${identity.userid}\nNo profile yet. Make one with "nntp2 profile --handle <h>".`);
    } else {
      show(current);
    }
    return;
  }

  if (values.handle !== undefined && !HANDLE.test(values.handle)) {
    throw new Error("a handle is 1 to 64 letters, digits, '.', '_' or '-', and does not start with a dot");
  }
  const handle = values.handle ?? current?.handle;
  const file = await writeOwnProfile(config.meDir, identity, {
    ...(handle === undefined ? {} : { handle }),
    friends: current?.friends ?? [],
    bio: values.bio ?? current?.bio ?? "",
    others: current?.others ?? [],
  });
  console.log(`Wrote ${file}. It is not published until you commit and push it.`);
}

function show(p: Profile): void {
  console.log(`userid:  ${p.user}`);
  console.log(`handle:  ${p.handle ?? "(none)"}`);
  console.log(`updated: ${p.updated}`);
  for (const f of p.friends) console.log(`friend:  ${f.name} ${f.user} ${f.url}`);
  if (p.bio !== "") console.log(`\n${p.bio}`);
}

const commands: Record<string, (args: string[]) => Promise<void>> = { keygen, profile };

const [name, ...rest] = process.argv.slice(2);
const command = name === undefined ? undefined : commands[name];
if (command === undefined) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  try {
    await command(rest);
  } catch (e) {
    console.error(`nntp2 ${name}: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}
