#!/usr/bin/env node
/** The nntp2 command. */
import { parseArgs } from "node:util";
import { config } from "./config.ts";
import type { Profile } from "./profile.ts";
import { createKeyFile, loadKeyFile, readOwnProfile, updateOwnProfile } from "./store.ts";

const USAGE = `usage:
  nntp2 keygen                                  create an identity
  nntp2 profile [--handle <h>] [--bio <text>]   show your profile, or change and sign it`;

async function keygen(args: string[]): Promise<void> {
  parseArgs({ args, options: {}, allowPositionals: false });
  const identity = await createKeyFile(config.meDir, config.keyFile);
  console.log(`Created ${config.keyFile}. Keep it safe: it is your identity, and nothing can recover it.`);
  console.log(`Your public key: ${identity.publicKey}`);
}

async function profile(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: { handle: { type: "string" }, bio: { type: "string" } },
    allowPositionals: false,
  });
  const identity = await loadKeyFile(config.keyFile);
  const current = await readOwnProfile(config.meDir, identity.publicKey);

  if (values.handle === undefined && values.bio === undefined) {
    if (current === undefined) {
      console.log(`public key: ${identity.publicKey}\nNo profile yet. Make one with "nntp2 profile --handle <h>".`);
    } else {
      show(current);
    }
    return;
  }

  const file = await updateOwnProfile(config.meDir, identity, {
    ...(values.handle === undefined ? {} : { handle: values.handle }),
    ...(values.bio === undefined ? {} : { bio: values.bio }),
  });
  console.log(`Wrote ${file}. It is not published until you commit and push it.`);
}

function show(p: Profile): void {
  console.log(`public key: ${p.publicKey}`);
  console.log(`handle:     ${p.handle ?? "(none)"}`);
  console.log(`updated:    ${p.updated}`);
  for (const c of p.connections) {
    const name = c.alias ?? c.handle ?? "";
    console.log(`connection: ${c.type} ${name} ${c.publicKey} ${c.location}`);
  }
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
