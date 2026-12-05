// Creates any missing role key in the repo-root .env. Never overwrites an existing key.
// Prints addresses only; private keys never leave .env.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { DEFAULT_RPC, ENV_PATH, REPO_ROOT, ROLES } from "../src/env.js";

const existing = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, "utf8") : "";
const has = (k: string) => new RegExp(`^${k}=`, "m").test(existing);

const lines: string[] = [];
if (!has("SEPOLIA_RPC_URL")) lines.push(`SEPOLIA_RPC_URL=${DEFAULT_RPC}`);
for (const role of ROLES) {
  if (!has(`${role}_PK`)) lines.push(`${role}_PK=${generatePrivateKey()}`);
}
if (lines.length) {
  appendFileSync(ENV_PATH, (existing && !existing.endsWith("\n") ? "\n" : "") + lines.join("\n") + "\n", {
    mode: 0o600,
  });
}

// Re-read and print addresses.
const env = readFileSync(ENV_PATH, "utf8");
console.log(`keys in ${ENV_PATH} (${lines.length} added)\n`);
for (const role of ROLES) {
  const m = env.match(new RegExp(`^${role}_PK=(0x[0-9a-fA-F]{64})`, "m"));
  if (!m) throw new Error(`malformed ${role}_PK`);
  console.log(`${role.padEnd(12)} ${privateKeyToAccount(m[1] as `0x${string}`).address}`);
}

// Template for others: names only.
writeFileSync(
  resolve(REPO_ROOT, ".env.example"),
  ["SEPOLIA_RPC_URL=" + DEFAULT_RPC, ...ROLES.map((r) => `${r}_PK=`)].join("\n") + "\n",
);
