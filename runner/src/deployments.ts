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

export interface LeagueRecord {
  parent: string;
  oracle?: { address: Address; deployTx: Hex };
  arena?: { address: Address; eliminator: Address; deployTx: Hex };
  registryL?: { address: Address; deployTx: Hex };
  prizePoolBindTx?: Hex;
}

export interface NameRecord {
  name: string;
  owner: Address;
  subregistry: Address;
  resolver: Address;
  secret: Hex;
  commitTx?: Hex;
  registerTx?: Hex;
  burnTx?: Hex; // parent only: repoint rights revoked
}

export interface SeasonAgentRecord {
  label: string;
  name: string;
  vault: Address;
  key: Address;
  resolver: Address;
  fanRegistry: Address;
  resolverTx?: Hex;
  setupTx?: Hex; // setter grants + setup-key root revoke
  registerTx?: Hex;
}

export interface SeasonRecord {
  label: string;
  registry: Address;
  registryTx?: Hex;
  parentEntryTx?: Hex;
  createTx?: Hex;
  startTx?: Hex;
  agents: SeasonAgentRecord[];
  run?: SeasonRun; // Step 7: written by the runner as the season plays out
}

/** Step 7: one round as played on-chain. Keyed by agent label. */
export interface RoundRun {
  commits: Record<string, Hex>; // relayed by the broadcaster, signed by each agent key
  reveals: Record<string, Hex>;
  theses: Record<string, Hex>; // lns.thesis written by the agent key itself
  settleTx?: Hex;
  outcomes?: number; // bitmask: ETH up, BTC up, |ETH| > x1, |ETH| > x2
  eliminated?: string;
  eliminateTx?: Hex;
}

export interface SeasonRun {
  fans?: { name: string; owner: Address; tx: Hex }[];
  rounds: Record<string, RoundRun>;
  champion?: string;
  claimTx?: Hex;
}

/** Step 6: the agent policy installed on a vault (two signed batches). */
export interface VaultPolicyRecord {
  agentKey: Address;
  guardTx?: Hex; // REGISTER_FUNCTION commit/reveal + Arena allowlisted
  rbacTx?: Hex; // LNS_AGENT role + relay rights for the broadcaster
}

/** A refused action, sent on purpose so the refusal is on-chain. */
export interface EvidenceRecord {
  what: string;
  from: Address; // who sent the transaction
  signer?: Address; // who signed the meta-transaction, when relayed
  to: Address;
  error: string;
  args: string;
  tx: Hex;
}

export interface Deployments {
  chainId: number;
  prizePool?: { address: Address; deployTx?: Hex; prizeWei: string };
  accounts: Record<string, AccountRecord>;
  treasuryRoles?: { configTx: Hex; roles: Record<string, Address[]> };
  requests: Record<string, RequestRecord>;
  funding: Record<string, Hex[]>;
  league?: LeagueRecord;
  names?: Record<string, NameRecord>;
  seasons?: Record<string, SeasonRecord>;
  vaults?: Record<string, VaultPolicyRecord>;
  evidence?: Record<string, EvidenceRecord>;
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

/** Reload, change, save: the runner and one-off scripts can both write without losing each other's edits. */
export function updateDeployments(f: (d: Deployments) => void): Deployments {
  const d = loadDeployments();
  f(d);
  saveDeployments(d);
  return d;
}

/** The run record of season n, created on first use (inside updateDeployments). */
export function seasonRun(d: Deployments, n: bigint | string): SeasonRun {
  const s = d.seasons?.[n.toString()];
  if (!s) throw new Error(`season ${n} not in deployments`);
  return (s.run ??= { rounds: {} });
}

export function roundRun(run: SeasonRun, r: bigint | string): RoundRun {
  return (run.rounds[r.toString()] ??= { commits: {}, reveals: {}, theses: {} });
}

export function requireAccount(d: Deployments, name: string): AccountRecord {
  const a = d.accounts[name];
  if (!a) throw new Error(`account "${name}" not minted yet. Run: npm run mint`);
  return a;
}
