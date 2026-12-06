// Prints season <n> as Markdown for the README: every round's commits, reveals, theses, settlement
// and elimination with links, plus current scores read from the Arena. Read-only.
//   npm run season:report -- 0
import { formatEther, type Hex } from "viem";
import { A } from "../src/artifacts.js";
import { loadDeployments } from "../src/deployments.js";
import { etherscanTx } from "../src/env.js";
import { PHASES, seasonInfo } from "../src/fleet.js";
import { read } from "../src/tx.js";

const n = BigInt(process.argv[2] ?? "0");
const d = loadDeployments();
const arena = d.league!.arena!.address;
const rec = d.seasons?.[n.toString()];
if (!rec) throw new Error(`season ${n} not deployed`);
const run = rec.run ?? { rounds: {} };
const link = (h?: Hex, text = "tx") => (h ? `[${text}](${etherscanTx(h)})` : "");
const s = await seasonInfo(arena, n);
const Q = ["ETH↑", "BTC↑", `|ΔETH|>${s.x1Bps / 100}%`, `|ΔETH|>${s.x2Bps / 100}%`];

console.log(`Season ${n} (\`${s.label}.${d.league!.parent}\`): **${PHASES[s.phase]}**, ${s.aliveCount} of ${s.agentCount} alive. ${link(rec.startTx, "start")}`);
if (run.fans?.length) console.log(`\nFans: ${run.fans.map((f) => `\`${f.name}\` ${link(f.tx)}`).join(" · ")}`);

console.log(`\n| Agent | Score (ln, ×1e6) | Status |\n|---|---|---|`);
for (let i = 0; i < s.agentCount; i++) {
  const a = await read<{ label: string; alive: boolean; score: bigint }>(arena, A.Arena().abi, "agentInfo", [n, BigInt(i)]);
  const champ = s.champion === i + 1;
  console.log(`| \`${a.label}\` | ${a.score} | ${champ ? "**champion**" : a.alive ? "alive" : "eliminated"} |`);
}

console.log(`\n| Round | Commits (agent key signs, vault calls the Arena) | Reveals | Theses (agent key → its ENS record) | Settled: outcomes | Eliminated |\n|---|---|---|---|---|---|`);
for (const [r, rr] of Object.entries(run.rounds).sort(([a], [b]) => Number(a) - Number(b))) {
  const per = (m: Record<string, Hex>) => Object.entries(m).map(([l, h]) => link(h, l)).join(" ");
  const out = rr.outcomes === undefined ? "" : Q.map((q, i) => `${q} ${(rr.outcomes! >> i) & 1 ? "yes" : "no"}`).join(", ");
  console.log(`| ${r} | ${per(rr.commits)} | ${per(rr.reveals)} | ${per(rr.theses)} | ${rr.settleTx ? `${link(rr.settleTx, "settle")}: ${out}` : ""} | ${rr.eliminated ? `\`${rr.eliminated}\` ${link(rr.eliminateTx)}` : ""} |`);
}
if (run.claimTx) {
  const prize = await read<bigint>(d.prizePool!.address, A.PrizePool().abi, "prize");
  console.log(`\nChampion \`${run.champion}\` paid ${formatEther(prize)} ETH from the PrizePool to its vault: ${link(run.claimTx)}`);
}
