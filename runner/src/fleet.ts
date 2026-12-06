import { decodeAbiParameters, decodeFunctionResult, encodeFunctionData, parseAbi, type Address, type Hex } from "viem";
import { STRATEGIES } from "./agents.js";
import { A } from "./artifacts.js";
import { ENS, accountsKey, dnsEncode, labelId, namehash } from "./ens.js";
import { ROLES, addr, type Role } from "./env.js";
import { read } from "./tx.js";

/**
 * The fleet is read from the chain, never from config: the Arena lists who was issued a credential,
 * ENS says who still holds one, and each name's ENSIP-28 record says which key speaks for it. The
 * runner plays only the agents whose key it holds; anyone else's agent is left to its own runner.
 */
export interface SeasonInfo {
  registry: Address;
  label: string;
  phase: number; // 0 NONE, 1 SETUP, 2 LIVE, 3 FINISHED
  commitWindow: number;
  horizon: number;
  x1Bps: number;
  x2Bps: number;
  agentCount: number;
  aliveCount: number;
  champion: number; // index + 1
  round: number;
}

export interface RoundInfo {
  t0: bigint;
  commitClose: bigint;
  tRes: bigint;
  settled: boolean;
  eliminated: boolean;
  outcomes: number;
}

export interface Entry {
  commitment: Hex;
  revealed: boolean;
  p: readonly number[];
  roundScore: bigint;
}

export interface FleetAgent {
  index: number;
  label: string;
  name: string;
  vault: Address;
  key: Address;
  resolver: Address;
  alive: boolean; // Arena's view
  score: bigint;
  ensRegistered: boolean; // the season registry's view: the gate the Arena itself checks
  ensKey?: Address; // ENSIP-28 accounts[11155111], read through the Universal Resolver
  role?: Role; // our local key for it, if we hold one
  strategy?: string;
}

export const PHASES = ["NONE", "SETUP", "LIVE", "FINISHED"] as const;
const Ar = () => A.Arena().abi;
const REGISTERED = 2;

export const seasonInfo = (arena: Address, n: bigint) => read<SeasonInfo>(arena, Ar(), "seasonInfo", [n]);
export const roundInfo = (arena: Address, n: bigint, r: bigint) => read<RoundInfo>(arena, Ar(), "roundInfo", [n, r]);
export const entryOf = (arena: Address, n: bigint, r: bigint, i: number) => read<Entry>(arena, Ar(), "entryOf", [n, r, BigInt(i)]);

const dataAbi = parseAbi(["function data(bytes32 node, string key) view returns (bytes)"]);

/** ENSIP-28 key for `name` through the Universal Resolver (undefined if the name doesn't resolve). */
export async function ensKeyOf(name: string): Promise<Address | undefined> {
  try {
    const [result] = await read<[Hex, Address]>(ENS.UNIVERSAL_RESOLVER, A.UR().abi, "resolve", [
      dnsEncode(name),
      encodeFunctionData({ abi: dataAbi, functionName: "data", args: [namehash(name), accountsKey] }),
    ]);
    const word = decodeFunctionResult({ abi: dataAbi, functionName: "data", data: result });
    return decodeAbiParameters([{ type: "address" }], word)[0];
  } catch {
    return undefined;
  }
}

/** Local agent keys, by address. Only the keys present in .env count. */
export function localAgentKeys(): Map<string, Role> {
  const out = new Map<string, Role>();
  for (const r of ROLES.filter((x) => x.startsWith("AGENT_"))) {
    try {
      out.set(addr(r).toLowerCase(), r);
    } catch {
      // key not in .env: not ours to play
    }
  }
  return out;
}

export async function discover(arena: Address, n: bigint): Promise<{ season: SeasonInfo; agents: FleetAgent[] }> {
  const season = await seasonInfo(arena, n);
  const keys = localAgentKeys();
  const agents: FleetAgent[] = [];
  for (let i = 0; i < season.agentCount; i++) {
    const a = await read<{ label: string; vault: Address; key: Address; resolver: Address; alive: boolean; score: bigint }>(
      arena,
      Ar(),
      "agentInfo",
      [n, BigInt(i)],
    );
    const name = await read<string>(arena, Ar(), "agentName", [n, BigInt(i)]);
    const ensRegistered = (await read<number>(season.registry, A.Registry().abi, "getStatus", [labelId(a.label)])) === REGISTERED;
    const ensKey = ensRegistered ? await ensKeyOf(name) : undefined;
    const role = keys.get(a.key.toLowerCase());
    agents.push({
      index: i,
      label: a.label,
      name,
      vault: a.vault,
      key: a.key,
      resolver: a.resolver,
      alive: a.alive,
      score: a.score,
      ensRegistered,
      ensKey,
      role,
      strategy: STRATEGIES[a.label] ? a.label : undefined,
    });
  }
  return { season, agents };
}

/** Why the runner will not play this agent, or undefined if it will. */
export function notPlayable(a: FleetAgent): string | undefined {
  if (!a.alive) return "eliminated";
  if (!a.ensRegistered) return "credential not registered in ENS";
  if (!a.role) return "no local key (someone else's agent)";
  if (!a.ensKey || a.ensKey.toLowerCase() !== a.key.toLowerCase()) return `ENSIP-28 key ${a.ensKey ?? "missing"} != Arena key ${a.key}`;
  if (!a.strategy) return "no strategy for this label";
  return undefined;
}
