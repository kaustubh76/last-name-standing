// The league runner: plays every agent whose key is in .env (through its governed vault) and keeps
// the season moving (settle -> eliminate -> next round -> champion paid). Restart-safe: the chain says
// what has happened; runner/state holds only each play's probabilities and salt, fsynced before the
// commit is signed. Holds BROADCASTER + agent keys only, never DEPLOYER.
//   npm run runner -- <season>              loop every 10 s
//   npm run runner -- <season> --dry --once one pass, prints decisions and actions, sends nothing
//   npm run runner -- <season> --selftest   proves the settle path on live Sepolia with eth_call only
import { randomBytes } from "node:crypto";
import { bytesToHex, type Address, type Hex } from "viem";
import { STRATEGIES, type DecisionContext } from "../src/agents.js";
import { A } from "../src/artifacts.js";
import { aggregatorAbi } from "../src/chainlink.js";
import { loadDeployments, roundRun, seasonRun, updateDeployments } from "../src/deployments.js";
import { dnsEncode } from "../src/ens.js";
import { etherscanTx, pub, wallet } from "../src/env.js";
import { PHASES, discover, entryOf, notPlayable, roundInfo, seasonInfo, type FleetAgent, type RoundInfo, type SeasonInfo } from "../src/fleet.js";
import { arenaFeeds, claim, eliminate, settle, settleProofs } from "../src/keeper.js";
import { loadHistory, outcomesFor, type FeedRound } from "../src/market.js";
import { HEARTBEAT, loadPlay, savePlay, writeDurable, type Play } from "../src/state.js";
import { read, send } from "../src/tx.js";
import { signAndRelay } from "../src/vault.js";

const args = process.argv.slice(2);
const n = BigInt(args.find((a) => /^\d+$/.test(a)) ?? "0");
const ONCE = args.includes("--once");
const DRY = args.includes("--dry");
const SELFTEST = args.includes("--selftest");
const TICK_MS = 10_000;
const ZERO32 = `0x${"0".repeat(64)}`;

const d0 = loadDeployments();
const arena = d0.league!.arena!.address;
const Ar = A.Arena().abi;
const feeds = await arenaFeeds(arena);

const stamp = () => new Date().toISOString().slice(11, 19);
const log = (m: string) => console.log(`${stamp()} ${m}`);
let lastStatus = "";
// Log a status line when it changes, ignoring countdowns (so the log is one line per event).
const status = (m: string) => {
  const key = m.replace(/\d+(\.\d+)?m\b|\d+ min/g, "");
  if (key !== lastStatus) log(m);
  lastStatus = key;
};
const short = (e: unknown) => ((e as { shortMessage?: string }).shortMessage ?? (e as Error).message ?? String(e)).split("\n")[0]!;
const mins = (s: bigint) => `${(Number(s) / 60).toFixed(1)}m`;
const record = (round: bigint, f: (rr: ReturnType<typeof roundRun>) => void) =>
  updateDeployments((d) => f(roundRun(seasonRun(d, n), round)));

// ---------------------------------------------------------------- market data (the feeds themselves)
let eth: FeedRound[] = [];
let btc: FeedRound[] = [];
async function refreshMarket(now: bigint) {
  const since = now - 49n * 3600n;
  eth = await loadHistory(feeds.eth, since, eth);
  btc = await loadHistory(feeds.btc, since, btc);
}
const ctx = (s: SeasonInfo, now: bigint, tLock: bigint, tRes: bigint): DecisionContext => ({ now, tLock, tRes, x1Bps: s.x1Bps, x2Bps: s.x2Bps, eth, btc });

// ---------------------------------------------------------------- fleet (from the Arena + ENS)
let fleetKey = "";
let fleet: FleetAgent[] = [];
async function getFleet(s: SeasonInfo): Promise<FleetAgent[]> {
  const k = `${s.phase}:${s.round}:${s.aliveCount}`;
  if (k === fleetKey) return fleet;
  fleet = (await discover(arena, n)).agents;
  fleetKey = k;
  for (const a of fleet) log(`  ${a.label.padEnd(5)} ${a.name}  ${notPlayable(a) ?? `plays (key ${a.role}, ENSIP-28 verified)`}`);
  return fleet;
}

// ---------------------------------------------------------------- phases
async function commitPhase(s: SeasonInfo, round: bigint, r: RoundInfo, now: bigint) {
  for (const a of (await getFleet(s)).filter((x) => !notPlayable(x))) {
    const e = await entryOf(arena, n, round, a.index);
    if (e.commitment !== ZERO32) continue;
    let play = loadPlay(arena, n, round, a.label);
    if (!play) {
      await refreshMarket(now);
      const dec = STRATEGIES[a.strategy!]!(ctx(s, now, r.commitClose, r.tRes));
      const salt = bytesToHex(randomBytes(32));
      const h = await read<Hex>(arena, Ar, "commitmentOf", [n, round, a.vault, dec.p, salt]);
      play = { season: n.toString(), round: round.toString(), label: a.label, vault: a.vault, p: dec.p, salt, h, thesis: dec.thesis, decidedAt: now.toString(), inputs: dec.inputs };
      if (DRY) {
        log(`  [dry] ${a.label}: would commit p=${dec.p.join("/")}  "${dec.thesis}"`);
        continue;
      }
      savePlay(arena, play); // durable BEFORE the commit is signed: a crash after this can still reveal
      log(`  ${a.label} decided p=${play.p.join("/")}`);
    }
    if (DRY) continue;
    const res = await signAndRelay(a.role!, a.vault, arena, "commit", [n, round, play.h]);
    if (res.ok || res.error === "AlreadyCommitted") {
      play.commitTx = res.hash;
      savePlay(arena, play);
      record(round, (rr) => (rr.commits[a.label] = res.hash));
      log(`  ✓ ${a.label} committed through vault ${a.vault}  ${etherscanTx(res.hash)}`);
    } else {
      log(`  ✗ ${a.label} commit failed inside the vault: ${res.error}  ${etherscanTx(res.hash)}`);
    }
  }
}

async function revealPhase(s: SeasonInfo, round: bigint) {
  const mine = (await getFleet(s)).filter((a) => a.role);
  for (const a of mine) {
    const e = await entryOf(arena, n, round, a.index);
    if (e.commitment === ZERO32 || e.revealed) continue;
    const play = loadPlay(arena, n, round, a.label);
    if (!play) {
      log(`  !! ${a.label} committed in round ${round} but has no state file: cannot reveal`);
      continue;
    }
    if (play.h.toLowerCase() !== e.commitment.toLowerCase()) {
      log(`  !! ${a.label}: state file commitment ${play.h} != on-chain ${e.commitment}`);
      continue;
    }
    if (DRY) {
      log(`  [dry] ${a.label}: would reveal p=${play.p.join("/")}`);
      continue;
    }
    const res = await signAndRelay(a.role!, a.vault, arena, "reveal", [n, round, play.p, play.salt]);
    if (res.ok || res.error === "AlreadyRevealed") {
      play.revealTx = res.hash;
      savePlay(arena, play);
      record(round, (rr) => (rr.reveals[a.label] = res.hash));
      log(`  ✓ ${a.label} revealed p=${play.p.join("/")}  ${etherscanTx(res.hash)}`);
    } else {
      log(`  ✗ ${a.label} reveal failed inside the vault: ${res.error}  ${etherscanTx(res.hash)}`);
    }
  }
  if (!DRY) for (const a of mine) await writeThesis(a, round);
}

/** After its reveal, the agent key writes its reasoning to its own ENS record (an EAC setter grant). */
async function writeThesis(a: FleetAgent, round: bigint) {
  const play: Play | undefined = loadPlay(arena, n, round, a.label);
  if (!play?.revealTx || play.thesisTx) return;
  if ((await pub.getBalance({ address: a.key })) === 0n) return log(`  (${a.label}: agent key has no gas for its thesis)`);
  try {
    const tx = await send(
      wallet(a.role!),
      { address: a.resolver, abi: A.Resolver().abi, functionName: "setText", args: [dnsEncode(a.name), "lns.thesis", play.thesis] },
      `${a.label} thesis -> ${a.name} lns.thesis (signed by its own key)`,
    );
    play.thesisTx = tx;
    savePlay(arena, play);
    record(round, (rr) => (rr.theses[a.label] = tx));
  } catch (e) {
    log(`  (${a.label} thesis not written: ${short(e)})`);
  }
}

async function preview(s: SeasonInfo, now: bigint) {
  await refreshMarket(now);
  const tLock = now + BigInt(s.commitWindow);
  const tRes = tLock + BigInt(s.horizon);
  log(`  decisions if a round opened now (lock +${mins(tLock - now)}, resolve +${mins(tRes - now)}); ${eth.length} ETH / ${btc.length} BTC rounds loaded`);
  for (const a of await getFleet(s)) {
    if (!a.strategy) continue;
    const dec = STRATEGIES[a.strategy]!(ctx(s, now, tLock, tRes));
    log(`  [dry] ${a.label.padEnd(5)} p=${dec.p.join("/").padEnd(12)} "${dec.thesis}"`);
  }
}

// ---------------------------------------------------------------- tick
async function tick() {
  const now = (await pub.getBlock()).timestamp;
  if (!DRY) writeDurable(HEARTBEAT, JSON.stringify({ season: n.toString(), at: Date.now(), chainTime: now.toString() }) + "\n");
  const s = await seasonInfo(arena, n);
  const phase = PHASES[s.phase];
  // Keep the feed history warm (incremental: one read per feed when nothing new), so a decision is
  // instant when a round opens; the commit window is only minutes.
  if (phase === "SETUP" || phase === "LIVE") await refreshMarket(now).catch((e) => log(`market refresh failed: ${short(e)}`));

  if (phase === "SETUP") {
    status(`season ${n} SETUP: waiting for \`npm run season:start -- ${n}\``);
    await getFleet(s);
    if (DRY) await preview(s, now);
    return;
  }
  if (phase === "FINISHED") {
    const champ = await read<{ label: string }>(arena, Ar, "agentInfo", [n, BigInt(s.champion - 1)]);
    status(`season ${n} FINISHED: champion ${champ.label}. ${await claim(arena, loadDeployments(), n, DRY)}`);
    updateDeployments((d) => (seasonRun(d, n).champion = champ.label));
    return;
  }
  if (phase !== "LIVE") return status(`season ${n} ${phase}`);

  const round = BigInt(s.round);
  const r = await roundInfo(arena, n, round);
  if (now < r.commitClose) {
    status(`season ${n} round ${round}: COMMIT (closes in ${mins(r.commitClose - now)}), ${s.aliveCount} alive`);
    await commitPhase(s, round, r, now);
  } else if (now < r.tRes) {
    status(`season ${n} round ${round}: REVEAL (resolves in ${mins(r.tRes - now)})`);
    await revealPhase(s, round);
  } else if (!r.settled) {
    await revealPhase(s, round).catch(() => {}); // theses still owed
    status(`season ${n} round ${round}: ${await settle(arena, feeds, n, round, r, DRY)}`);
  } else if (!r.eliminated) {
    status(`season ${n} round ${round}: ${await eliminate(arena, feeds, n, round, DRY)}`);
  }
}

// ---------------------------------------------------------------- selftest (no transactions)
async function selftest() {
  const s = await seasonInfo(arena, n);
  const latest = async (f: Address) => (await pub.readContract({ address: f, abi: aggregatorAbi, functionName: "latestRoundData" }))[3];
  const [le, lb] = await Promise.all([latest(feeds.eth), latest(feeds.btc)]);
  const tRes = (le < lb ? le : lb) - 60n;
  const tLock = tRes - BigInt(s.horizon);
  const pr = await settleProofs(feeds, { commitClose: tLock, tRes });
  let fails = 0;
  const check = (ok: boolean, what: string) => {
    if (!ok) fails++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${what}`);
  };
  check(pr.missing.length === 0, `a past window (lock ${tLock}, resolve ${tRes}) has all four rounds`);
  const O = A.Oracle().abi;
  const legs: [string, Address, bigint, typeof pr.ethLock][] = [
    ["ETH lock", feeds.eth, tLock, pr.ethLock],
    ["BTC lock", feeds.btc, tLock, pr.btcLock],
    ["ETH resolve", feeds.eth, tRes, pr.ethRes],
    ["BTC resolve", feeds.btc, tRes, pr.btcRes],
  ];
  for (const [what, feed, t, p] of legs) {
    const v = await read<bigint>(feeds.oracle, O, "priceAt", [feed, t, p!.roundId]);
    check(v === p!.answer, `${what}: the deployed oracle accepts round ${p!.roundId} (${Number(v) / 1e8})`);
    const later = await read<bigint>(feeds.oracle, O, "priceAt", [feed, t, p!.roundId + 1n]).then(
      () => "accepted",
      () => "refused",
    );
    if (p!.roundId + 1n <= (await pub.readContract({ address: feed, abi: aggregatorAbi, functionName: "latestRoundData" }))[0]) {
      check(later === "refused", `${what}: the next round is refused (no cherry-picking)`);
    }
  }
  const local = outcomesFor(pr.ethLock!.answer, pr.ethRes!.answer, pr.btcLock!.answer, pr.btcRes!.answer, s.x1Bps, s.x2Bps);
  const onchain = await read<number>(arena, Ar, "outcomesFor", [pr.ethLock!.answer, pr.ethRes!.answer, pr.btcLock!.answer, pr.btcRes!.answer, s.x1Bps, s.x2Bps]);
  const mask = local.reduce((m, b, i) => m | (b ? 1 << i : 0), 0);
  check(mask === Number(onchain), `outcomes match Arena.outcomesFor (${mask.toString(2).padStart(4, "0")})`);
  const now = (await pub.getBlock()).timestamp;
  await preview(s, now);
  console.log(`\n${fails === 0 ? "ALL PASS" : `${fails} FAIL`} (no transactions sent)`);
  if (fails) process.exitCode = 1;
}

// ---------------------------------------------------------------- main
if (SELFTEST) {
  await selftest();
} else {
  log(`runner: arena ${arena}, season ${n}${DRY ? " (dry: nothing is sent)" : ""}`);
  for (;;) {
    try {
      await tick();
    } catch (e) {
      log(`tick error: ${short(e)}`);
      lastStatus = "";
    }
    if (ONCE) break;
    await new Promise((res) => setTimeout(res, TICK_MS));
  }
}
