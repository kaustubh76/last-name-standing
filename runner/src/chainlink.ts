import type { Address, PublicClient } from "viem";

/** Chainlink price feed proxies on Sepolia (mirrors contracts/src/oracle/ChainlinkSepolia.sol). */
export const FEEDS = {
  ETH_USD: "0x694AA1769357215DE4FAC081bf1f309aDC325306",
  BTC_USD: "0x1b44F3514812d835EB1BDB0acB33d3fA3351Ee43",
} as const satisfies Record<string, Address>;

export const aggregatorAbi = [
  {
    type: "function",
    name: "getRoundData",
    stateMutability: "view",
    inputs: [{ name: "roundId", type: "uint80" }],
    outputs: [
      { name: "roundId", type: "uint80" },
      { name: "answer", type: "int256" },
      { name: "startedAt", type: "uint256" },
      { name: "updatedAt", type: "uint256" },
      { name: "answeredInRound", type: "uint80" },
    ],
  },
  {
    type: "function",
    name: "latestRoundData",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "roundId", type: "uint80" },
      { name: "answer", type: "int256" },
      { name: "startedAt", type: "uint256" },
      { name: "updatedAt", type: "uint256" },
      { name: "answeredInRound", type: "uint80" },
    ],
  },
] as const;

export interface RoundProof {
  roundId: bigint;
  answer: bigint;
  updatedAt: bigint;
  prevUpdatedAt: bigint; // strictly < t: proves roundId is the FIRST round at or after t
}

const PHASE_SHIFT = 64n;

async function round(client: PublicClient, feed: Address, roundId: bigint) {
  const [, answer, , updatedAt] = await client.readContract({
    address: feed,
    abi: aggregatorAbi,
    functionName: "getRoundData",
    args: [roundId],
  });
  return { answer, updatedAt };
}

/**
 * The unique round ChainlinkRoundOracle.priceAt(feed, t, roundId) accepts: the first round
 * updated at or after `t`. Returns null when no round at or after `t` exists yet.
 * Exponential step back from the latest round, then binary search (rounds update in order).
 */
export async function findRoundAt(client: PublicClient, feed: Address, t: bigint): Promise<RoundProof | null> {
  const [latestId, latestAnswer, , latestUpdated] = await client.readContract({
    address: feed,
    abi: aggregatorAbi,
    functionName: "latestRoundData",
  });
  if (latestUpdated < t) return null;

  const phaseFirst = ((latestId >> PHASE_SHIFT) << PHASE_SHIFT) + 1n; // aggregator round 1
  // invariant: updatedAt(hi) >= t; find lo with updatedAt(lo) < t
  let hi = latestId;
  let step = 1n;
  let lo = hi - 1n;
  for (;;) {
    if (lo < phaseFirst) lo = phaseFirst;
    const { updatedAt } = await round(client, feed, lo);
    if (updatedAt < t) break;
    if (lo === phaseFirst) {
      throw new Error(`first round at/after ${t} is the first of its phase: not provable (PhaseBoundary)`);
    }
    hi = lo;
    step *= 2n;
    lo = hi - step;
  }
  while (hi - lo > 1n) {
    const mid = (lo + hi) / 2n;
    if ((await round(client, feed, mid)).updatedAt >= t) hi = mid;
    else lo = mid;
  }

  const target = hi === latestId ? { answer: latestAnswer, updatedAt: latestUpdated } : await round(client, feed, hi);
  const prev = await round(client, feed, hi - 1n);
  if (!(prev.updatedAt < t && target.updatedAt >= t)) throw new Error("round search invariant broken");
  return { roundId: hi, answer: target.answer, updatedAt: target.updatedAt, prevUpdatedAt: prev.updatedAt };
}
