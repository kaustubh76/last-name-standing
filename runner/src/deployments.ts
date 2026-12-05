import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { Address, Hex } from "viem";
import { REPO_ROOT } from "./env.js";

/** Committed record of everything deployed on Sepolia: the README links to it. */
export const DEPLOYMENTS_PATH = process.env.DEPLOYMENTS_FILE
  ? resolve(process.env.DEPLOYMENTS_FILE)
  : resolve(REPO_ROOT, "deployments/sepolia.json");

export interface AccountRecord {
  address: Address;
  mintTx: Hex;
  owner: Address;
  broadcaster: Address;
  recovery: Address;
  timeLockSec: string;
}

export interface RequestRecord {
  txId: string;
  payee: Address;
  valueWei: string;
  requester: Address;
  requestTx: Hex;
  releaseTime: string; // unix seconds
  releaseTimeUtc: string;
  status?: "pending" | "approved" | "cancelled";
  resolveTx?: Hex;
}

export interface Deployments {
  chainId: number;
  prizePool?: { address: Address; deployTx?: Hex; prizeWei: string };
  accounts: Record<string, AccountRecord>;
  treasuryRoles?: { configTx: Hex; roles: Record<string, Address[]> };
  requests: Record<string, RequestRecord>;
  funding: Record<string, Hex[]>;
}

export function loadDeployments(): Deployments {
  if (!existsSync(DEPLOYMENTS_PATH)) {
    return { chainId: 11155111, accounts: {}, requests: {}, funding: {} };
  }
  const d = JSON.parse(readFileSync(DEPLOYMENTS_PATH, "utf8")) as Deployments;
  d.accounts ??= {};
  d.requests ??= {};
  d.funding ??= {};
  return d;
}

export function saveDeployments(d: Deployments): void {
  mkdirSync(dirname(DEPLOYMENTS_PATH), { recursive: true });
  writeFileSync(DEPLOYMENTS_PATH, JSON.stringify(d, null, 2) + "\n");
}

export function requireAccount(d: Deployments, name: string): AccountRecord {
  const a = d.accounts[name];
  if (!a) throw new Error(`account "${name}" not minted yet. Run: npm run mint`);
  return a;
}
