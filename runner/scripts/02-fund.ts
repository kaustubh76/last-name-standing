// Tops up helper wallets with gas from DEPLOYER, and the Treasury with prize money.
// Safe to re-run: only sends the difference when a balance is below target.
import { formatEther, parseEther, type Address } from "viem";
import { addr, etherscanTx, pub, wallet, type Role } from "../src/env.js";
import { loadDeployments, saveDeployments } from "../src/deployments.js";

const GAS_TARGETS: [Role, bigint][] = [
  ["BROADCASTER", parseEther("0.02")], // Step 1 batches; from Step 7, every agent commit/reveal relay
  ["REFEREE", parseEther("0.003")],
  ["COUNCIL1", parseEther("0.003")],
  ["COUNCIL2", parseEther("0.003")],
  ["AGENT_VOL", parseEther("0.001")], // Step 6 evidence: sends two refused transactions itself
  // Step 7: each agent key writes its own lns.thesis (an ENS setter grant), so it needs a little gas.
  ["AGENT_MOM", parseEther("0.0005")],
  ["AGENT_HALF", parseEther("0.0005")],
  ["AGENT_LLM", parseEther("0.0005")],
  ["RELAYER", parseEther("0.005")], // fan joins (npm run fan, later the web app)
];
const TREASURY_TARGET = parseEther(process.env.TREASURY_FUND_ETH ?? "0.06");

const deployer = wallet("DEPLOYER");
const d = loadDeployments();

async function topUp(label: string, to: Address, target: bigint) {
  const bal = await pub.getBalance({ address: to });
  if (bal >= target) {
    console.log(`= ${label.padEnd(12)} ${formatEther(bal)} ETH (target ${formatEther(target)})`);
    return;
  }
  const value = target - bal;
  const hash = await deployer.sendTransaction({ to, value, account: deployer.account!, chain: deployer.chain });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`funding ${label} failed: ${hash}`);
  (d.funding[label] ??= []).push(hash);
  saveDeployments(d);
  console.log(`+ ${label.padEnd(12)} +${formatEther(value)} ETH  ${etherscanTx(hash)}`);
}

console.log(`deployer balance ${formatEther(await pub.getBalance({ address: addr("DEPLOYER") }))} ETH`);
for (const [role, target] of GAS_TARGETS) await topUp(role, addr(role), target);

const treasury = d.accounts.treasury?.address;
if (treasury) await topUp("treasury", treasury, TREASURY_TARGET);
else console.log("treasury not minted yet: run `npm run mint`, then this again");
