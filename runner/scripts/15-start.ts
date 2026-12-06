// Opens season <n>: the Arena gives up its registrar role on the season registry (the roster is now
// locked; only the Eliminator can remove) and round 0 starts. DEPLOYER (the Arena owner) sends it.
// Refuses unless everything that has to play is ready: a round opened with nobody playing costs every
// agent a missed reveal, and the lowest labelhash goes out.
//   npm run season:start -- 0        (FORCE=1 skips the runner-heartbeat check, e.g. on a fork)
import { existsSync, readFileSync } from "node:fs";
import { formatEther, parseEther } from "viem";
import { A } from "../src/artifacts.js";
import { aggregatorAbi } from "../src/chainlink.js";
import { loadDeployments, updateDeployments } from "../src/deployments.js";
import { addr, pub, wallet } from "../src/env.js";
import { PHASES, discover, notPlayable } from "../src/fleet.js";
import { arenaFeeds } from "../src/keeper.js";
import { HEARTBEAT } from "../src/state.js";
import { send } from "../src/tx.js";
import { missingGuardActions, missingRoleActions } from "../src/vault.js";

const n = BigInt(process.argv[2] ?? "0");
const d = loadDeployments();
const arena = d.league!.arena!.address;
let fails = 0;
const check = (ok: boolean, what: string, note = "") => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${note ? `  (${note})` : ""}`);
};

const { season, agents } = await discover(arena, n);
check(PHASES[season.phase] === "SETUP", `season ${n} is in SETUP`, PHASES[season.phase]);
for (const a of agents) {
  check(!notPlayable(a), `${a.name}: registered, ENSIP-28 key = Arena key, local key + strategy`, notPlayable(a) ?? a.role);
  check((await missingGuardActions(a.vault, arena)).length === 0 && (await missingRoleActions(a.vault, a.key)).length === 0, `${a.label}: vault policy installed (commit/reveal on the Arena only)`);
}
const bc = await pub.getBalance({ address: addr("BROADCASTER") });
check(bc >= parseEther("0.005"), "broadcaster has gas to relay", `${formatEther(bc)} ETH`);

const feeds = await arenaFeeds(arena);
const now = (await pub.getBlock()).timestamp;
for (const [name, f] of [["ETH/USD", feeds.eth], ["BTC/USD", feeds.btc]] as const) {
  const [, , , upd] = await pub.readContract({ address: f, abi: aggregatorAbi, functionName: "latestRoundData" });
  check(now - upd < 90n * 60n, `${name} feed is live`, `latest round ${Math.round(Number(now - upd) / 60)} min old`);
}

const hb = existsSync(HEARTBEAT) ? (JSON.parse(readFileSync(HEARTBEAT, "utf8")) as { season: string; at: number }) : undefined;
const fresh = !!hb && hb.season === n.toString() && Date.now() - hb.at < 60_000;
if (process.env.FORCE) console.log(`SKIP  runner heartbeat (FORCE)`);
else check(fresh, "the runner is running for this season (heartbeat < 60 s)", hb ? `last ${Math.round((Date.now() - hb.at) / 1000)} s ago, season ${hb.season}` : "no heartbeat: npm run runner:bg");

if (fails) {
  console.log(`\n${fails} FAIL: not starting season ${n}`);
  process.exit(1);
}
const tx = await send(wallet("DEPLOYER"), { address: arena, abi: A.Arena().abi, functionName: "startSeason", args: [n] }, `Arena.startSeason(${n}): roster locked, round 0 open`);
updateDeployments((dd) => {
  dd.seasons![n.toString()]!.startTx = tx;
});
console.log(`\nseason ${n} is LIVE. Watch: tail -f runner/state/runner.log`);
