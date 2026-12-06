import "server-only";
import { decodeFunctionData, labelhash, parseAbi, parseAbiItem, type Address, type Hex } from "viem";
import { arenaAbi, guardControllerReadAbi, registryAbi } from "@/gen/abi";
import { evidence } from "@/gen/evidence";
import { ARENA, ARENA_DEPLOY_BLOCK, ELIMINATOR, ENS, FEEDS, PARENT_LABEL, PRIZE_POOL } from "./config";
import { roleNames } from "./roles";
import { getSnapshot, server } from "./snapshot";
import type { Snapshot } from "./types";

const DEPLOYER = evidence.treasury.owner as Address;
const L = evidence.league.registryL.address as Address;
const TREASURY = evidence.treasury.address as Address;
const REFEREE = (evidence.treasuryRoles.roles.REFEREE[0] ?? DEPLOYER) as Address;
const TX_STATUS = ["UNDEFINED", "PENDING", "EXECUTING", "PROCESSING_PAYMENT", "CANCELLED", "COMPLETED", "FAILED"];

const ROLES_CHANGED = parseAbiItem("event EACRolesChanged(uint256 indexed resource, address indexed account, uint256 oldRoleBitmap, uint256 newRoleBitmap)");
const aggregatorAbi = parseAbi([
  "function getRoundData(uint80 roundId) view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);

export function labelFor(a: string, snap: Snapshot): string {
  const x = a.toLowerCase();
  if (x === ARENA.toLowerCase()) return "Arena";
  if (x === ELIMINATOR.toLowerCase()) return "Eliminator";
  if (x === DEPLOYER.toLowerCase()) return "deployer (setup key)";
  if (x === TREASURY.toLowerCase()) return "Treasury";
  for (const s of snap.seasons) for (const ag of s.agents) {
    if (ag.key.toLowerCase() === x) return `${ag.label}'s key`;
    if (ag.vault.toLowerCase() === x) return `${ag.label}'s vault`;
  }
  return "other";
}

export interface RoleRow { registry: string; registryAddr: string; account: string; who: string; resource: string; roles: string[]; everHeld: string[] }
export interface OracleProof {
  season: number;
  round: number;
  settleTx: string;
  legs: { feed: string; leg: "lock" | "resolve"; t: number; rid: string; updatedAt: number; prevUpdatedAt: number; answer: number; eventAnswer: number; ok: boolean }[];
}
export interface TreasuryRow { key: string; txId: string; payee: string; valueEth: number; requestTx: string; releaseTime: number; status: string; resolveTx?: string }

export interface ProofData {
  block: number;
  snap: Snapshot;
  roles: RoleRow[];
  parentRoles: string[];
  noResolver: { name: string; resolver: string }[];
  oracle: OracleProof[];
  treasury: TreasuryRow[];
  plays: { season: number; label: string; vault: string; commits: number; reveals: number; lastTx?: string }[];
}

const proofCache = new Map<string, OracleProof>();
let memo: { at: number; data: ProofData } | null = null;

export async function proofData(): Promise<ProofData> {
  if (memo && Date.now() - memo.at < 30_000) return memo.data;
  const snap = await getSnapshot();
  const block = BigInt(snap.block);

  // 1. every account that ever held a role on the league's registries, and what it holds now
  const regs: { label: string; address: Address }[] = [{ label: "registry L (under lastname.eth)", address: L }];
  for (const s of snap.seasons) {
    regs.push({ label: `season registry ${s.label}`, address: s.registry as Address });
    for (const a of s.agents) regs.push({ label: `${a.label}.${s.label} fan registry`, address: a.fanRegistry as Address });
  }
  const logs = await server.getLogs({ address: regs.map((r) => r.address), event: ROLES_CHANGED, fromBlock: ARENA_DEPLOY_BLOCK, toBlock: block });
  const held = new Map<string, { reg: (typeof regs)[number]; resource: bigint; account: Address; ever: bigint }>();
  for (const l of logs) {
    const reg = regs.find((r) => r.address.toLowerCase() === l.address.toLowerCase())!;
    const k = `${l.address}:${l.args.resource}:${l.args.account}`;
    const prev = held.get(k);
    held.set(k, { reg, resource: l.args.resource!, account: l.args.account!, ever: (prev?.ever ?? 0n) | (l.args.newRoleBitmap ?? 0n) | (l.args.oldRoleBitmap ?? 0n) });
  }
  const list = [...held.values()];
  const [now, parent, ...resolvers] = await Promise.all([
    server.multicall({
      contracts: list.map((h) => ({ address: h.reg.address, abi: registryAbi, functionName: "roles", args: [h.resource, h.account] })) as never,
      allowFailure: true,
      blockNumber: block,
    }) as Promise<({ status: "success"; result: bigint } | { status: "failure" })[]>,
    server.readContract({ address: ENS.ETH_REGISTRY, abi: registryAbi, functionName: "roles", args: [BigInt(labelhashOf(PARENT_LABEL)), DEPLOYER], blockNumber: block }) as Promise<bigint>,
    server.readContract({ address: ENS.ETH_REGISTRY, abi: registryAbi, functionName: "getResolver", args: [PARENT_LABEL], blockNumber: block }) as Promise<Address>,
    ...snap.seasons.map((s) => server.readContract({ address: L, abi: registryAbi, functionName: "getResolver", args: [s.label], blockNumber: block }) as Promise<Address>),
  ]);
  const roles: RoleRow[] = list.map((h, i) => {
    const r = now[i];
    const cur = r && r.status === "success" ? r.result : 0n;
    return {
      registry: h.reg.label,
      registryAddr: h.reg.address,
      account: h.account,
      who: labelFor(h.account, snap),
      resource: h.resource === 0n ? "root" : `0x${h.resource.toString(16).slice(0, 10)}…`,
      roles: roleNames(cur),
      everHeld: roleNames(h.ever),
    };
  });
  const noResolver = [
    { name: `${PARENT_LABEL}.eth`, resolver: resolvers[0]! },
    ...snap.seasons.map((s, i) => ({ name: s.name, resolver: resolvers[i + 1]! })),
  ];

  // 2. oracle proofs: the 4 round ids each settle used, re-checked against Chainlink now (in parallel; cached forever)
  const settledRounds = snap.seasons.flatMap((s) => s.rounds.filter((r) => r.settled && r.settleTx).map((r) => ({ s, r })));
  const oracle: OracleProof[] = (
    await Promise.all(
      settledRounds.map(async ({ s, r }): Promise<OracleProof | null> => {
        const hit = proofCache.get(r.settleTx!);
        if (hit) return hit;
        try {
          const tx = await server.getTransaction({ hash: r.settleTx as Hex });
          const { args } = decodeFunctionData({ abi: arenaAbi, data: tx.input });
          const [, , ethLock, btcLock, ethRes, btcRes] = args as unknown as bigint[];
          const legs = [
            { feed: "ETH/USD", leg: "lock" as const, t: r.commitClose, rid: ethLock!, addr: FEEDS.eth.address, ev: r.ethLock },
            { feed: "BTC/USD", leg: "lock" as const, t: r.commitClose, rid: btcLock!, addr: FEEDS.btc.address, ev: r.btcLock },
            { feed: "ETH/USD", leg: "resolve" as const, t: r.tRes, rid: ethRes!, addr: FEEDS.eth.address, ev: r.ethRes },
            { feed: "BTC/USD", leg: "resolve" as const, t: r.tRes, rid: btcRes!, addr: FEEDS.btc.address, ev: r.btcRes },
          ];
          const rd = (await server.multicall({
            contracts: legs.flatMap((l) => [
              { address: l.addr, abi: aggregatorAbi, functionName: "getRoundData", args: [l.rid] },
              { address: l.addr, abi: aggregatorAbi, functionName: "getRoundData", args: [l.rid - 1n] },
            ]) as never,
            allowFailure: true,
            blockNumber: block,
          })) as ({ status: "success"; result: readonly [bigint, bigint, bigint, bigint, bigint] } | { status: "failure" })[];
          const proof: OracleProof = {
            season: s.n,
            round: r.r,
            settleTx: r.settleTx!,
            legs: legs.map((l, i) => {
              const cur = rd[2 * i];
              const prev = rd[2 * i + 1];
              const c = cur && cur.status === "success" ? cur.result : null;
              const p = prev && prev.status === "success" ? prev.result : null;
              const updatedAt = c ? Number(c[3]) : 0;
              const prevUpdatedAt = p ? Number(p[3]) : 0;
              const answer = c ? Number(c[1]) : 0;
              return { feed: l.feed, leg: l.leg, t: l.t, rid: l.rid.toString(), updatedAt, prevUpdatedAt, answer, eventAnswer: l.ev, ok: !!c && !!p && prevUpdatedAt < l.t && l.t <= updatedAt && answer === l.ev };
            }),
          };
          proofCache.set(r.settleTx!, proof);
          return proof;
        } catch {
          return null; // proof unavailable right now; the round still links its settle tx
        }
      }),
    )
  ).filter((x): x is OracleProof => !!x);

  // 3. treasury requests: role-gated read, so the caller is the REFEREE address (never Multicall3)
  const treasury: TreasuryRow[] = await Promise.all(
    Object.entries(evidence.requests).map(async ([key, q]) => {
      const base = { key, txId: q.txId, payee: q.payee, valueEth: Number(q.valueWei) / 1e18, requestTx: q.requestTx, releaseTime: Number(q.releaseTime), resolveTx: (q as { resolveTx?: string }).resolveTx };
      try {
        const rec = (await server.readContract({ address: TREASURY, abi: guardControllerReadAbi, functionName: "getTransaction", args: [BigInt(q.txId)], account: REFEREE })) as { releaseTime: bigint; status: number };
        return { ...base, releaseTime: Number(rec.releaseTime), status: TX_STATUS[Number(rec.status)] ?? String(rec.status) };
      } catch {
        return { ...base, status: ((q as { status?: string }).status ?? "pending").toUpperCase() };
      }
    }),
  );

  // 4. allowed plays: every commit/reveal the Arena recorded from a vault
  const plays: ProofData["plays"] = [];
  for (const s of snap.seasons)
    for (const a of s.agents) {
      const entries = s.rounds.map((r) => r.entries.find((e) => e.index === a.index)).filter(Boolean);
      const commits = entries.filter((e) => e!.commitTx).length;
      if (!commits) continue;
      const last = [...entries].reverse().find((e) => e!.commitTx);
      plays.push({ season: s.n, label: a.label, vault: a.vault, commits, reveals: entries.filter((e) => e!.revealTx).length, lastTx: last?.commitTx });
    }

  const data: ProofData = {
    block: snap.block,
    snap,
    roles,
    parentRoles: roleNames(parent),
    noResolver,
    oracle,
    treasury,
    plays,
  };
  memo = { at: Date.now(), data };
  return data;
}

function labelhashOf(l: string) {
  return labelhash(l);
}
