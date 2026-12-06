import "server-only";
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  decodeFunctionResult,
  fallback,
  http,
  labelhash,
  parseAbi,
  parseEventLogs,
  type Address,
  type Hex,
  type Log,
} from "viem";
import { sepolia } from "viem/chains";
import { arenaAbi, prizePoolAbi, registryAbi, universalResolverAbi } from "@/gen/abi";
import { ARENA, ARENA_DEPLOY_BLOCK, ELIMINATOR, ENS, FEEDS, PARENT, PRIZE_POOL, SERVER_RPCS } from "./config";
import { addrAbi, addrCall, dnsEncode, RESOLVER_NOT_FOUND, textAbi, textCall } from "./ens";
import type {
  AgentSnap,
  ChainEvent,
  EntrySnap,
  FanSnap,
  FeedRound,
  FeedSnap,
  NameCheck,
  RoundSnap,
  SeasonSnap,
  Snapshot,
} from "./types";

/** Server reads: a keyed RPC if SEPOLIA_RPC_URL is set, then public fallbacks. Every read is pinned
 *  to one block a little behind the tip (load-balanced RPCs may not have the newest block yet, and
 *  publicnode refuses archive reads, so we never read old state). */
export const server = createPublicClient({
  chain: sepolia,
  transport: fallback(SERVER_RPCS.map((u) => http(u, { timeout: 15_000, retryCount: 1, retryDelay: 300 }))),
});

const aggregatorAbi = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function getRoundData(uint80 roundId) view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);

const EVENTS = [...arenaAbi, ...prizePoolAbi].filter((x) => x.type === "event");
const MAX_FAN_CHECKS = 40;
export const NO_ADDR = "no address record: only an ancestor's resolver answered (no such name)";
const SEPOLIA_SLOT = 12;

type Res<T = unknown> = { status: "success"; result: T } | { status: "failure"; error: Error };

/** Only ResolverNotFound means dead; anything else is "unknown" (never shown as dead). */
function failure(err: unknown): { state: "dead" | "unknown"; error: string } {
  if (err instanceof BaseError) {
    const rev = err.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    const name = rev?.data?.errorName ?? rev?.signature ?? "";
    if (name === "ResolverNotFound" || name === RESOLVER_NOT_FOUND) return { state: "dead", error: "ResolverNotFound" };
    return { state: "unknown", error: name || err.shortMessage };
  }
  return { state: "unknown", error: String(err).slice(0, 120) };
}

function urAddr(name: string, r: Res | undefined): NameCheck {
  if (!r) return { name, state: "unchecked" };
  if (r.status === "failure") return { name, ...failure(r.error) };
  const [data] = r.result as [Hex, Address];
  try {
    const a = decodeFunctionResult({ abi: addrAbi, functionName: "addr", data });
    // under a living agent ANY subname "resolves" through the agent's resolver (ancestor fallback),
    // so a zero address means "no such name", never alive
    if (/^0x0{40}$/i.test(a)) return { name, state: "unknown", error: NO_ADDR };
    return { name, state: "alive", addr: a };
  } catch {
    return { name, state: "unknown", error: "undecodable addr" };
  }
}

function urText(r: Res | undefined): string | undefined {
  if (!r || r.status === "failure") return undefined;
  const [data] = r.result as [Hex, Address];
  try {
    const t = decodeFunctionResult({ abi: textAbi, functionName: "text", data });
    return t || undefined;
  } catch {
    return undefined;
  }
}

// ── logs (incremental, cached per instance) ────────────────────────────────
let logCache: { to: bigint; logs: Log[] } | null = null;

async function leagueLogs(toBlock: bigint): Promise<Log[]> {
  const STEP = 45_000n;
  // re-read a few blocks behind the cached tip so a shallow reorg can't leave a stale log behind
  const from = logCache ? (logCache.to > ARENA_DEPLOY_BLOCK + 6n ? logCache.to - 6n : ARENA_DEPLOY_BLOCK) : ARENA_DEPLOY_BLOCK;
  const fresh: Log[] = [];
  for (let f = from; f <= toBlock; f += STEP) {
    const t = f + STEP - 1n < toBlock ? f + STEP - 1n : toBlock;
    fresh.push(...(await server.getLogs({ address: [ARENA, PRIZE_POOL], fromBlock: f, toBlock: t })));
  }
  const kept = (logCache?.logs ?? []).filter((l) => (l.blockNumber ?? 0n) < from);
  const seen = new Set<string>();
  const all = [...kept, ...fresh].filter((l) => {
    const k = `${l.transactionHash}:${l.logIndex}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  logCache = { to: toBlock, logs: all };
  return all;
}

// ── chainlink history ──────────────────────────────────────────────────────
async function feedSnap(key: "eth" | "btc", latest: readonly [bigint, bigint, bigint, bigint, bigint], needBefore: number | null, block: bigint): Promise<FeedSnap> {
  const toRound = (rid: bigint, answer: bigint, updatedAt: bigint): FeedRound => ({
    roundId: rid.toString(),
    answer: Number(answer),
    updatedAt: Number(updatedAt),
  });
  const latestRound = toRound(latest[0], latest[1], latest[3]);
  const recent: FeedRound[] = [latestRound];
  const address = FEEDS[key].address;
  const fetchBack = async (from: number, count: number) => {
    const ids = Array.from({ length: count }, (_, k) => latest[0] - BigInt(from + k));
    const res = (await server.multicall({
      contracts: ids.map((id) => ({ address, abi: aggregatorAbi, functionName: "getRoundData", args: [id] })),
      allowFailure: true,
      blockNumber: block,
    })) as Res<readonly [bigint, bigint, bigint, bigint, bigint]>[];
    for (const r of res) {
      if (r.status !== "success" || r.result[3] === 0n) break;
      recent.push(toRound(r.result[0], r.result[1], r.result[3]));
    }
  };
  await fetchBack(1, 6);
  if (needBefore !== null && recent[recent.length - 1]!.updatedAt >= needBefore) await fetchBack(7, 40);
  const gaps = recent.slice(0, -1).map((r, i) => r.updatedAt - recent[i + 1]!.updatedAt).sort((a, b) => a - b);
  const medianIntervalSec = gaps.length ? gaps[Math.floor(gaps.length / 2)]! : 0;
  return { key, label: FEEDS[key].label, address, latest: latestRound, recent, medianIntervalSec };
}

// ── the snapshot ───────────────────────────────────────────────────────────
async function build(): Promise<Snapshot> {
  const head = await server.getBlockNumber({ cacheTime: 0 });
  const block = head - 2n;
  const blk = await server.getBlock({ blockNumber: block });
  const blockTime = Number(blk.timestamp);
  const at = (l: Log) => {
    const ts = (l as unknown as { blockTimestamp?: bigint | string }).blockTimestamp;
    if (ts !== undefined && ts !== null) return Number(BigInt(ts));
    return blockTime - Number(block - (l.blockNumber ?? block)) * SEPOLIA_SLOT;
  };

  const logs = parseEventLogs({ abi: EVENTS, logs: await leagueLogs(block) }) as unknown as (Log & {
    eventName: string;
    args: Record<string, unknown>;
    address: Address;
  })[];
  logs.sort((a, b) => Number((a.blockNumber ?? 0n) - (b.blockNumber ?? 0n)) || (a.logIndex ?? 0) - (b.logIndex ?? 0));
  const fromArena = logs.filter((l) => l.address.toLowerCase() === ARENA.toLowerCase());
  const fromPool = logs.filter((l) => l.address.toLowerCase() === PRIZE_POOL.toLowerCase());
  const ev = (name: string) => fromArena.filter((l) => l.eventName === name);
  const num = (v: unknown) => Number(v as bigint);

  // seasons and agents discovered from events (the fleet is never hard-coded)
  const seasonNs = [...new Set(ev("SeasonCreated").map((l) => num(l.args.season)))].sort((a, b) => a - b);
  const agentsOf = new Map<number, { index: number; label: string }[]>();
  for (const l of ev("AgentRegistered")) {
    const n = num(l.args.season);
    agentsOf.set(n, [...(agentsOf.get(n) ?? []), { index: num(l.args.index), label: String(l.args.label) }]);
  }
  const roundsOf = new Map<number, number[]>();
  for (const l of ev("RoundOpened")) {
    const n = num(l.args.season);
    roundsOf.set(n, [...(roundsOf.get(n) ?? []), num(l.args.round)]);
  }

  // ── multicall A: game state + registry status + feeds ──
  type C = { address: Address; abi: readonly unknown[]; functionName: string; args?: readonly unknown[] };
  const calls: C[] = [];
  const idx = {
    season: new Map<number, number>(),
    agent: new Map<string, number>(),
    round: new Map<string, number>(),
    entry: new Map<string, number>(),
  };
  for (const n of seasonNs) {
    idx.season.set(n, calls.push({ address: ARENA, abi: arenaAbi, functionName: "seasonInfo", args: [BigInt(n)] }) - 1);
    for (const a of agentsOf.get(n) ?? [])
      idx.agent.set(`${n}:${a.index}`, calls.push({ address: ARENA, abi: arenaAbi, functionName: "agentInfo", args: [BigInt(n), BigInt(a.index)] }) - 1);
    for (const r of roundsOf.get(n) ?? []) {
      idx.round.set(`${n}:${r}`, calls.push({ address: ARENA, abi: arenaAbi, functionName: "roundInfo", args: [BigInt(n), BigInt(r)] }) - 1);
      for (const a of agentsOf.get(n) ?? [])
        idx.entry.set(`${n}:${r}:${a.index}`, calls.push({ address: ARENA, abi: arenaAbi, functionName: "entryOf", args: [BigInt(n), BigInt(r), BigInt(a.index)] }) - 1);
    }
  }
  const iEth = calls.push({ address: FEEDS.eth.address, abi: aggregatorAbi, functionName: "latestRoundData" }) - 1;
  const iBtc = calls.push({ address: FEEDS.btc.address, abi: aggregatorAbi, functionName: "latestRoundData" }) - 1;
  const iPrize = calls.push({ address: PRIZE_POOL, abi: prizePoolAbi, functionName: "prize" }) - 1;

  const [A, poolBal] = await Promise.all([
    server.multicall({ contracts: calls as never, allowFailure: true, blockNumber: block, batchSize: 1 << 16 }) as Promise<Res[]>,
    server.getBalance({ address: PRIZE_POOL, blockNumber: block }),
  ]);
  const ok = <T,>(i: number | undefined): T | undefined => {
    const r = i === undefined ? undefined : A[i];
    return r && r.status === "success" ? (r.result as T) : undefined;
  };

  // registry status per agent needs each season's registry: second small multicall
  type SInfo = { registry: Address; label: string; phase: number; commitWindow: number; horizon: number; x1Bps: number; x2Bps: number; agentCount: number; aliveCount: number; champion: number; round: number };
  const sInfo = new Map<number, SInfo>();
  for (const n of seasonNs) {
    const s = ok<SInfo>(idx.season.get(n));
    if (s) sInfo.set(n, s);
  }
  const statusCalls: C[] = [];
  const statusIdx = new Map<string, number>();
  for (const n of seasonNs)
    for (const a of agentsOf.get(n) ?? [])
      statusIdx.set(`${n}:${a.index}`, statusCalls.push({ address: sInfo.get(n)!.registry, abi: registryAbi, functionName: "getStatus", args: [BigInt(labelhash(a.label))] }) - 1);

  // ── multicall B: every name through the Universal Resolver ──
  const ur = (name: string, data: Hex): C => ({ address: ENS.UNIVERSAL_RESOLVER, abi: universalResolverAbi, functionName: "resolve", args: [dnsEncode(name), data] });
  const urCalls: C[] = [];
  const urIdx = new Map<string, number>();
  const push = (key: string, c: C) => urIdx.set(key, urCalls.push(c) - 1);
  push(`addr:${PARENT}`, ur(PARENT, addrCall(PARENT)));
  const agentName = (n: number, label: string) => `${label}.${sInfo.get(n)?.label ?? `s${n}`}.${PARENT}`;
  for (const n of seasonNs) {
    const sName = `${sInfo.get(n)?.label ?? `s${n}`}.${PARENT}`;
    push(`addr:${sName}`, ur(sName, addrCall(sName)));
    for (const a of agentsOf.get(n) ?? []) {
      const nm = agentName(n, a.label);
      push(`addr:${nm}`, ur(nm, addrCall(nm)));
      for (const k of ["lns.identity", "lns.thesis", "lns.score", "agent-context"]) push(`text:${nm}:${k}`, ur(nm, textCall(nm, k)));
    }
  }
  // fans: newest first; every fan of a living agent up to the cap, plus one per dead agent
  const fanEvents = ev("FanJoined").map((l) => {
    const n = num(l.args.season);
    const ai = num(l.args.agentIndex);
    const label = (agentsOf.get(n) ?? []).find((a) => a.index === ai)?.label ?? `#${ai}`;
    return { n, ai, fanLabel: String(l.args.fanLabel), owner: String(l.args.fanOwner), name: `${String(l.args.fanLabel)}.${agentName(n, label)}`, tx: l.transactionHash!, block: Number(l.blockNumber), at: at(l) };
  });
  const checkFans = new Set<string>();
  for (const f of [...fanEvents].reverse()) {
    if (checkFans.size >= MAX_FAN_CHECKS) break;
    checkFans.add(f.name);
  }
  for (const f of checkFans) push(`addr:${f}`, ur(f, addrCall(f)));

  const [S, B] = await Promise.all([
    server.multicall({ contracts: statusCalls as never, allowFailure: true, blockNumber: block, batchSize: 1 << 16 }) as Promise<Res[]>,
    server.multicall({ contracts: urCalls as never, allowFailure: true, blockNumber: block, batchSize: 1 << 16 }) as Promise<Res[]>,
  ]);
  const urGet = (key: string) => {
    const i = urIdx.get(key);
    return i === undefined ? undefined : B[i];
  };

  // ── multicall C: each agent's own identity name (learned from lns.identity) ──
  const identities = new Set<string>();
  for (const n of seasonNs)
    for (const a of agentsOf.get(n) ?? []) {
      const id = urText(urGet(`text:${agentName(n, a.label)}:lns.identity`));
      if (id) identities.add(id);
    }
  const idList = [...identities];
  const C3 = idList.length
    ? ((await server.multicall({ contracts: idList.map((nm) => ur(nm, addrCall(nm))) as never, allowFailure: true, blockNumber: block })) as Res[])
    : [];
  const idCheck = new Map(idList.map((nm, i) => [nm, urAddr(nm, C3[i])]));

  // ── feeds: enough history to place the open round's lock/resolve rounds ──
  let needBefore: number | null = null;
  for (const n of seasonNs) {
    const s = sInfo.get(n);
    if (s?.phase !== 2) continue;
    const r = ok<{ commitClose: bigint; settled: boolean }>(idx.round.get(`${n}:${s.round}`));
    if (r && !r.settled) needBefore = Math.min(needBefore ?? Infinity, Number(r.commitClose));
  }
  const ethLatest = ok<readonly [bigint, bigint, bigint, bigint, bigint]>(iEth);
  const btcLatest = ok<readonly [bigint, bigint, bigint, bigint, bigint]>(iBtc);
  if (!ethLatest || !btcLatest) throw new Error("Chainlink read failed");
  const [eth, btc] = await Promise.all([feedSnap("eth", ethLatest, needBefore, block), feedSnap("btc", btcLatest, needBefore, block)]);

  // ── assemble ──
  const txOf = (name: string, pred: (l: (typeof fromArena)[number]) => boolean) => fromArena.find((l) => l.eventName === name && pred(l));
  const events: ChainEvent[] = [];
  const seasons: SeasonSnap[] = seasonNs.map((n) => {
    const s = sInfo.get(n)!;
    const sLabel = s.label;
    const isN = (l: (typeof fromArena)[number]) => num(l.args.season) === n;
    const agents: AgentSnap[] = (agentsOf.get(n) ?? []).map((a) => {
      const info = ok<{ label: string; id: bigint; vault: Address; key: Address; resolver: Address; fanRegistry: Address; payout: Address; alive: boolean; score: bigint }>(idx.agent.get(`${n}:${a.index}`));
      const nm = agentName(n, a.label);
      const died = txOf("Eliminated", (l) => isN(l) && num(l.args.index) === a.index);
      const st = S[statusIdx.get(`${n}:${a.index}`) ?? -1];
      const identity = urText(urGet(`text:${nm}:lns.identity`));
      return {
        index: a.index,
        label: a.label,
        name: nm,
        id: `0x${(info?.id ?? 0n).toString(16).padStart(64, "0")}`,
        vault: info?.vault ?? "",
        key: info?.key ?? "",
        resolver: info?.resolver ?? "",
        fanRegistry: info?.fanRegistry ?? "",
        payout: info?.payout ?? "",
        alive: info?.alive ?? false,
        score: Number(info?.score ?? 0n),
        ensStatus: st && st.status === "success" ? Number(st.result) : -1,
        check: urAddr(nm, urGet(`addr:${nm}`)),
        records: {
          identity,
          thesis: urText(urGet(`text:${nm}:lns.thesis`)),
          score: urText(urGet(`text:${nm}:lns.score`)),
          context: urText(urGet(`text:${nm}:agent-context`)),
        },
        identityCheck: identity ? idCheck.get(identity) : undefined,
        diedRound: died ? num(died.args.round) : undefined,
        diedTx: died?.transactionHash ?? undefined,
        diedAt: died ? at(died) : undefined,
      };
    });
    const rounds: RoundSnap[] = (roundsOf.get(n) ?? []).map((r) => {
      const info = ok<{ t0: bigint; commitClose: bigint; tRes: bigint; settled: boolean; eliminated: boolean; outcomes: number; ethLock: bigint; ethRes: bigint; btcLock: bigint; btcRes: bigint }>(idx.round.get(`${n}:${r}`));
      const isR = (l: (typeof fromArena)[number]) => isN(l) && num(l.args.round) === r;
      const entries: EntrySnap[] = (agentsOf.get(n) ?? []).map((a) => {
        const e = ok<{ commitment: Hex; revealed: boolean; p: readonly number[]; roundScore: bigint }>(idx.entry.get(`${n}:${r}:${a.index}`));
        const zero = !e || /^0x0+$/.test(e.commitment);
        return {
          index: a.index,
          commitment: zero ? null : e!.commitment,
          revealed: !!e?.revealed,
          p: e ? [...e.p].map(Number) : [0, 0, 0, 0],
          roundScore: Number(e?.roundScore ?? 0n),
          commitTx: txOf("Committed", (l) => isR(l) && num(l.args.index) === a.index)?.transactionHash ?? undefined,
          revealTx: txOf("Revealed", (l) => isR(l) && num(l.args.index) === a.index)?.transactionHash ?? undefined,
        };
      });
      const opened = txOf("RoundOpened", isR);
      const settled = txOf("Settled", isR);
      const elim = txOf("Eliminated", isR);
      return {
        r,
        t0: Number(info?.t0 ?? 0n),
        commitClose: Number(info?.commitClose ?? 0n),
        tRes: Number(info?.tRes ?? 0n),
        settled: !!info?.settled,
        eliminated: !!info?.eliminated,
        outcomes: Number(info?.outcomes ?? 0),
        ethLock: Number(info?.ethLock ?? 0n),
        ethRes: Number(info?.ethRes ?? 0n),
        btcLock: Number(info?.btcLock ?? 0n),
        btcRes: Number(info?.btcRes ?? 0n),
        entries,
        openedTx: opened?.transactionHash ?? undefined,
        settleTx: settled?.transactionHash ?? undefined,
        settledAt: settled ? at(settled) : undefined,
        eliminatedIndex: elim ? num(elim.args.index) : undefined,
        eliminateTx: elim?.transactionHash ?? undefined,
        eliminatedAt: elim ? at(elim) : undefined,
      };
    });
    const fans: FanSnap[] = fanEvents
      .filter((f) => f.n === n)
      .map((f) => ({
        label: f.fanLabel,
        name: f.name,
        owner: f.owner,
        agentIndex: f.ai,
        tx: f.tx,
        block: f.block,
        at: f.at,
        check: checkFans.has(f.name) ? urAddr(f.name, urGet(`addr:${f.name}`)) : { name: f.name, state: "unchecked" as const },
      }));
    const created = txOf("SeasonCreated", isN);
    const started = txOf("SeasonStarted", isN);
    const finished = txOf("SeasonFinished", isN);
    const sName = `${sLabel}.${PARENT}`;
    return {
      n,
      label: sLabel,
      name: sName,
      registry: s.registry,
      phase: Number(s.phase),
      commitWindow: Number(s.commitWindow),
      horizon: Number(s.horizon),
      x1Bps: Number(s.x1Bps),
      x2Bps: Number(s.x2Bps),
      agentCount: Number(s.agentCount),
      aliveCount: Number(s.aliveCount),
      champion: Number(s.champion),
      round: Number(s.round),
      agents,
      rounds,
      fans,
      ancestor: urAddr(sName, urGet(`addr:${sName}`)),
      createdTx: created?.transactionHash ?? undefined,
      startedTx: started?.transactionHash ?? undefined,
      startedAt: started ? at(started) : undefined,
      finishedTx: finished?.transactionHash ?? undefined,
      finishedAt: finished ? at(finished) : undefined,
    };
  });

  // chain log (newest first)
  const labelOf = (n: number, i: number) => seasons.find((s) => s.n === n)?.agents.find((a) => a.index === i)?.label;
  for (const l of fromArena) {
    const n = num(l.args.season);
    const i = l.args.index !== undefined ? num(l.args.index) : l.args.agentIndex !== undefined ? num(l.args.agentIndex) : undefined;
    let detail: string | undefined;
    switch (l.eventName) {
      case "Revealed":
        detail = (l.args.p as readonly number[]).map(Number).join("/");
        break;
      case "Settled":
        detail = `outcomes ${Number(l.args.outcomes).toString(2).padStart(4, "0").split("").reverse().join("")}`;
        break;
      case "Scored":
        detail = `${(Number(l.args.roundScore) / 1e6).toFixed(2)} → ${(Number(l.args.total) / 1e6).toFixed(2)}`;
        break;
      case "FanJoined":
        detail = String(l.args.fanLabel);
        break;
      case "Committed":
        detail = String(l.args.commitment).slice(0, 10);
        break;
    }
    if (l.eventName === "Scored" || l.eventName === "AgentRegistered") continue; // noisy; shown elsewhere
    events.push({
      kind: l.eventName,
      season: n,
      round: l.args.round !== undefined ? num(l.args.round) : undefined,
      index: i,
      label: i !== undefined ? labelOf(n, i) : undefined,
      tx: l.transactionHash!,
      block: Number(l.blockNumber),
      at: at(l),
      detail,
    });
  }
  for (const l of fromPool) {
    if (l.eventName !== "Funded" && l.eventName !== "Claimed") continue;
    events.push({
      kind: `Prize${l.eventName}`,
      season: l.args.season !== undefined ? num(l.args.season) : -1,
      tx: l.transactionHash!,
      block: Number(l.blockNumber),
      at: at(l),
      detail: `${(Number(l.args.amount) / 1e18).toFixed(3)} ETH`,
    });
  }
  events.sort((a, b) => b.block - a.block);

  return {
    block: Number(block),
    blockTime,
    servedAt: Math.floor(Date.now() / 1000),
    parent: PARENT,
    parentCheck: urAddr(PARENT, urGet(`addr:${PARENT}`)),
    arena: ARENA,
    eliminator: ELIMINATOR,
    prizePool: {
      address: PRIZE_POOL,
      balanceWei: poolBal.toString(),
      prizeWei: (ok<bigint>(iPrize) ?? 0n).toString(),
      claims: fromPool
        .filter((l) => l.eventName === "Claimed")
        .map((l) => ({ season: num(l.args.season), to: String(l.args.to), amountWei: String(l.args.amount), tx: l.transactionHash!, at: at(l) })),
      funded: fromPool
        .filter((l) => l.eventName === "Funded")
        .map((l) => ({ from: String(l.args.from), amountWei: String(l.args.amount), tx: l.transactionHash!, at: at(l) })),
    },
    feeds: { eth, btc },
    seasons,
    events: events.slice(0, 250),
  };
}

let last: { at: number; snap: Snapshot } | null = null;
let inflight: Promise<Snapshot> | null = null;
const TTL_MS = 4_000;

/** Memoised (4 s) and monotonic: never serves a snapshot older than the last one served. */
export async function getSnapshot(): Promise<Snapshot & { stale?: string }> {
  if (last && Date.now() - last.at < TTL_MS) return last.snap;
  if (!inflight) {
    inflight = build()
      .then((s) => {
        if (!last || s.block >= last.snap.block) last = { at: Date.now(), snap: s };
        return last.snap;
      })
      .finally(() => {
        inflight = null;
      });
  }
  try {
    return await inflight;
  } catch (e) {
    if (last) return { ...last.snap, stale: (e as Error).message.slice(0, 160) };
    throw e;
  }
}
