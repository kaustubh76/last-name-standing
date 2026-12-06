import { formatEther, type Address, type Hex } from "viem";
import { A } from "./artifacts.js";
import { aggregatorAbi, findRoundAt, type RoundProof } from "./chainlink.js";
import { roundRun, seasonRun, updateDeployments, type Deployments } from "./deployments.js";
import { pub, wallet } from "./env.js";
import type { RoundInfo } from "./fleet.js";
import { read, send } from "./tx.js";

/**
 * Everything the keeper does is permissionless and idempotent: settle with prices anyone can prove,
 * trigger the elimination the scores already decided, pay the champion. Every call is simulated
 * first (send() estimates gas), so a stale read only costs a tick. The keeper sends from the
 * BROADCASTER key, the same single hot key that relays agent plays (one process, one nonce).
 */
const Ar = () => A.Arena().abi;
const keeperWallet = () => wallet("BROADCASTER");

export interface Feeds {
  eth: Address;
  btc: Address;
  oracle: Address;
  eliminator: Address;
}

export async function arenaFeeds(arena: Address): Promise<Feeds> {
  const [eth, btc, oracle, eliminator] = await Promise.all([
    read<Address>(arena, Ar(), "ethFeed"),
    read<Address>(arena, Ar(), "btcFeed"),
    read<Address>(arena, Ar(), "oracle"),
    read<Address>(arena, Ar(), "eliminator"),
  ]);
  return { eth, btc, oracle, eliminator };
}

/** The four rounds the oracle will accept, or which one is still missing. */
export async function settleProofs(f: Feeds, r: Pick<RoundInfo, "commitClose" | "tRes">) {
  const [ethLock, btcLock, ethRes, btcRes] = await Promise.all([
    findRoundAt(pub, f.eth, r.commitClose),
    findRoundAt(pub, f.btc, r.commitClose),
    findRoundAt(pub, f.eth, r.tRes),
    findRoundAt(pub, f.btc, r.tRes),
  ]);
  const missing = [
    !ethLock && "ETH round at/after lock",
    !btcLock && "BTC round at/after lock",
    !ethRes && "ETH round at/after resolve",
    !btcRes && "BTC round at/after resolve",
  ].filter(Boolean) as string[];
  return { ethLock, btcLock, ethRes, btcRes, missing };
}

export async function settle(arena: Address, f: Feeds, n: bigint, round: bigint, r: RoundInfo, dry: boolean): Promise<string> {
  const pr = await settleProofs(f, r);
  if (pr.missing.length) {
    const [, , , ethUpd] = await pub.readContract({ address: f.eth, abi: aggregatorAbi, functionName: "latestRoundData" });
    const now = (await pub.getBlock()).timestamp;
    return `waiting for Chainlink: ${pr.missing.join(", ")} (latest ETH round ${Math.round(Number(now - ethUpd) / 60)} min old)`;
  }
  const rids = [pr.ethLock!, pr.btcLock!, pr.ethRes!, pr.btcRes!].map((p: RoundProof) => p.roundId);
  if (dry) return `would settle with rounds ${rids.join(", ")}`;
  const tx = await send(keeperWallet(), { address: arena, abi: Ar(), functionName: "settle", args: [n, round, ...rids] }, `settle season ${n} round ${round}`);
  const after = await read<RoundInfo>(arena, Ar(), "roundInfo", [n, round]);
  updateDeployments((d) => {
    const rr = roundRun(seasonRun(d, n), round);
    rr.settleTx = tx;
    rr.outcomes = Number(after.outcomes);
  });
  return `settled (outcomes ${Number(after.outcomes).toString(2).padStart(4, "0")})`;
}

export async function eliminate(arena: Address, f: Feeds, n: bigint, round: bigint, dry: boolean): Promise<string> {
  const [, label] = await read<[bigint, string]>(arena, Ar(), "loserOf", [n, round]);
  if (dry) return `would eliminate ${label}`;
  const tx = await send(keeperWallet(), { address: f.eliminator, abi: A.Eliminator().abi, functionName: "eliminate", args: [n] }, `eliminate ${label} (season ${n} round ${round})`);
  updateDeployments((d) => {
    const rr = roundRun(seasonRun(d, n), round);
    rr.eliminated = label;
    rr.eliminateTx = tx;
  });
  return `eliminated ${label}`;
}

/** Pays the champion, but only from a funded pool: an empty pool would burn the season's one claim. */
export async function claim(arena: Address, d: Deployments, n: bigint, dry: boolean): Promise<string> {
  const pool = d.prizePool?.address;
  if (!pool) return "no PrizePool";
  const P = A.PrizePool().abi;
  if (await read<boolean>(pool, P, "paid", [n])) return "prize already paid";
  const [bal, prize] = await Promise.all([pub.getBalance({ address: pool }), read<bigint>(pool, P, "prize")]);
  if (bal < prize) return `prize pool holds ${formatEther(bal)} < ${formatEther(prize)} ETH: approve the Treasury request, then the keeper claims`;
  const to = await read<Address>(arena, Ar(), "championPayout", [n]);
  if (dry) return `would pay ${formatEther(prize)} ETH to ${to}`;
  const tx: Hex = await send(keeperWallet(), { address: pool, abi: P, functionName: "claim", args: [n] }, `PrizePool.claim(${n}) -> ${to}`);
  updateDeployments((dd) => {
    seasonRun(dd, n).claimTx = tx;
  });
  return `paid ${formatEther(prize)} ETH to champion vault ${to}`;
}
