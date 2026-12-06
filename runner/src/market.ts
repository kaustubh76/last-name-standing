import type { Address } from "viem";
import { aggregatorAbi } from "./chainlink.js";
import { pub } from "./env.js";

/**
 * What the agents forecast is the Sepolia Chainlink feed itself: the Arena settles on the FIRST round
 * at or after tLock and the first at or after tRes (ChainlinkRoundOracle). These feeds update on a
 * ~1% deviation or a ~60 min heartbeat, so a 20 min window often holds no update at all (then every
 * question settles false), and whether one lands depends on how old the latest round is. This module
 * replays that exact rule over the feed's own recent history.
 */
export interface FeedRound {
  id: bigint;
  answer: bigint;
  updatedAt: bigint;
}

const PHASE_SHIFT = 64n;
const CHUNK = 40n;

/** Rounds (ascending) updated at or after `since`, extending `prev` with only the new ones. */
export async function loadHistory(feed: Address, since: bigint, prev: FeedRound[] = []): Promise<FeedRound[]> {
  const [latestId] = await pub.readContract({ address: feed, abi: aggregatorAbi, functionName: "latestRoundData" });
  const known = prev.length ? prev[prev.length - 1]!.id : 0n;
  if (latestId === known) return prev;
  const phaseFirst = ((latestId >> PHASE_SHIFT) << PHASE_SHIFT) + 1n;
  const stopAt = known > 0n ? known + 1n : phaseFirst;

  const fresh: FeedRound[] = [];
  for (let hi = latestId; hi >= stopAt; hi -= CHUNK) {
    const ids: bigint[] = [];
    for (let id = hi; id > hi - CHUNK && id >= stopAt; id--) ids.push(id);
    const res = (await pub.multicall({
      contracts: ids.map((id) => ({ address: feed, abi: aggregatorAbi, functionName: "getRoundData" as const, args: [id] as const })),
      allowFailure: false,
    })) as unknown as (readonly [bigint, bigint, bigint, bigint, bigint])[];
    let reachedSince = false;
    res.forEach(([, answer, , updatedAt], i) => {
      if (updatedAt === 0n) return;
      fresh.push({ id: ids[i]!, answer, updatedAt });
      if (updatedAt < since) reachedSince = true; // keep this one: the round in force at `since`
    });
    if (reachedSince) break;
  }
  const merged = [...prev, ...fresh].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return merged.filter((r, i) => i === 0 || r.id !== merged[i - 1]!.id);
}

/** Index of the first round with updatedAt >= t, or -1 (not published yet). */
export function firstAtOrAfter(rounds: FeedRound[], t: bigint): number {
  let lo = 0;
  let hi = rounds.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rounds[mid]!.updatedAt >= t) hi = mid;
    else lo = mid + 1;
  }
  return lo < rounds.length ? lo : -1;
}

/** Index of the last round with updatedAt <= t, or -1. */
export function lastAtOrBefore(rounds: FeedRound[], t: bigint): number {
  const i = firstAtOrAfter(rounds, t + 1n);
  return i === -1 ? rounds.length - 1 : i - 1;
}

/** Mirrors Arena.outcomesFor: [ETH up, BTC up, |ETH move| > x1, |ETH move| > x2]. */
export function outcomesFor(ethLock: bigint, ethRes: bigint, btcLock: bigint, btcRes: bigint, x1Bps: number, x2Bps: number): boolean[] {
  const diff = ethRes > ethLock ? ethRes - ethLock : ethLock - ethRes;
  return [ethRes > ethLock, btcRes > btcLock, diff * 10_000n > ethLock * BigInt(x1Bps), diff * 10_000n > ethLock * BigInt(x2Bps)];
}

export interface Rates {
  p: number[]; // fractions for the 4 questions
  n: number[]; // samples behind each
  conditioned: boolean[];
  pMoveEth: number; // P(an ETH update lands in the window)
  pMoveBtc: number;
}

export interface BacktestOpts {
  now: bigint;
  lockLead: bigint; // seconds from decision time to tLock
  resLead: bigint; // seconds from decision time to tRes
  x1Bps: number;
  x2Bps: number;
  ageEth?: bigint; // condition on the latest ETH round being this old at decision time (±tol)
  ageBtc?: bigint;
  tol?: bigint;
  span?: bigint;
  step?: bigint;
  minSamples?: number;
}

/** Replays the Arena's settlement rule at every minute of the last `span` seconds. Laplace-smoothed. */
export function backtest(eth: FeedRound[], btc: FeedRound[], o: BacktestOpts): Rates {
  const tol = o.tol ?? 450n;
  const span = o.span ?? 48n * 3600n;
  const step = o.step ?? 60n;
  const minSamples = o.minSamples ?? 30;
  type S = { ageE: bigint; ageB: bigint; out: boolean[]; moveE: boolean; moveB: boolean };
  const samples: S[] = [];
  for (let tau = o.now - span; tau + o.resLead <= o.now; tau += step) {
    const pe = lastAtOrBefore(eth, tau);
    const pb = lastAtOrBefore(btc, tau);
    if (pe < 0 || pb < 0) continue;
    const eL = firstAtOrAfter(eth, tau + o.lockLead);
    const eR = firstAtOrAfter(eth, tau + o.resLead);
    const bL = firstAtOrAfter(btc, tau + o.lockLead);
    const bR = firstAtOrAfter(btc, tau + o.resLead);
    if (eL < 0 || eR < 0 || bL < 0 || bR < 0) continue; // not published as of now
    samples.push({
      ageE: tau - eth[pe]!.updatedAt,
      ageB: tau - btc[pb]!.updatedAt,
      out: outcomesFor(eth[eL]!.answer, eth[eR]!.answer, btc[bL]!.answer, btc[bR]!.answer, o.x1Bps, o.x2Bps),
      moveE: eL !== eR,
      moveB: bL !== bR,
    });
  }
  const near = (a: bigint, b?: bigint) => b === undefined || (a > b ? a - b : b - a) <= tol;
  const ethPool = samples.filter((s) => near(s.ageE, o.ageEth));
  const btcPool = samples.filter((s) => near(s.ageB, o.ageBtc));
  const useE = o.ageEth !== undefined && ethPool.length >= minSamples;
  const useB = o.ageBtc !== undefined && btcPool.length >= minSamples;
  const E = useE ? ethPool : samples;
  const B = useB ? btcPool : samples;
  const rate = (pool: S[], f: (s: S) => boolean) => (pool.filter(f).length + 1) / (pool.length + 2);
  return {
    p: [rate(E, (s) => s.out[0]!), rate(B, (s) => s.out[1]!), rate(E, (s) => s.out[2]!), rate(E, (s) => s.out[3]!)],
    n: [E.length, B.length, E.length, E.length],
    conditioned: [useE, useB, useE, useE],
    pMoveEth: rate(E, (s) => s.moveE),
    pMoveBtc: rate(B, (s) => s.moveB),
  };
}

/** Change of the feed's published price over the last `window` seconds (0 if no update in it). */
export function lastChange(rounds: FeedRound[], now: bigint, window = 3600n): number {
  const a = lastAtOrBefore(rounds, now - window);
  const b = lastAtOrBefore(rounds, now);
  if (a < 0 || b < 0) return 0;
  return Number(rounds[b]!.answer - rounds[a]!.answer) / Number(rounds[a]!.answer);
}
