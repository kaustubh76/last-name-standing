// Read-only report: accounts, Treasury roles and grants, pending requests, and two simulated
// rejections (early approve, stranger request). Never sends a transaction.
import {
  GuardController,
  TX_STATUS_NAMES,
  explainError,
  fromContractValue,
  getActionsFromBitmap,

  txActionName,
} from "@bloxchain/sdk";
import { guardControllerAbi } from "@bloxchain/sdk/abi";
import { formatEther, type Address, type Hex } from "viem";
import { addr, chain, etherscanAddr, pub } from "../src/env.js";
import { loadDeployments } from "../src/deployments.js";
import { COUNCIL, NATIVE, NATIVE_TRANSFER_OP, REFEREE, roleHash } from "../src/treasury.js";

const d = loadDeployments();
const owner = addr("DEPLOYER");
const now = (await pub.getBlock()).timestamp; // chain time, not the laptop clock

console.log("== accounts");
if (d.prizePool) {
  const bal = await pub.getBalance({ address: d.prizePool.address });
  console.log(`prizePool   ${d.prizePool.address}  ${formatEther(bal)} ETH`);
}
for (const [name, a] of Object.entries(d.accounts)) {
  const bal = await pub.getBalance({ address: a.address });
  console.log(`${name.padEnd(11)} ${a.address}  ${formatEther(bal)} ETH`);
}

const treasury = d.accounts.treasury?.address;
if (!treasury) process.exit(0);
const gc = new GuardController(pub, undefined, treasury, chain, owner);

console.log(`\n== treasury ${etherscanAddr(treasury)}`);
console.log(`owner ${await gc.owner()}  recovery ${await gc.getRecovery()}`);
console.log(`broadcasters ${(await gc.getBroadcasters()).join(", ")}`);
console.log(`time-lock ${await gc.getTimeLockPeriodSec()}s  protocol ${await gc.protocolVersion()}`);

let metaBypass = false;
for (const role of [REFEREE, COUNCIL]) {
  const h = roleHash(role);
  let ws: Address[] = [];
  try {
    ws = await gc.getAuthorizedWallets(h, owner);
  } catch {
    console.log(`${role}: not created yet`);
    continue;
  }
  console.log(`${role}: ${ws.join(", ")}`);
  const perms = await gc.getActiveRolePermissions(h, owner);
  for (const p of perms as { functionSelector: Hex; grantedActionsBitmap: number | bigint }[]) {
    const actions = getActionsFromBitmap(fromContractValue(p.grantedActionsBitmap));
    if (actions.some((a) => txActionName(a).includes("META"))) metaBypass = true;
    console.log(`   ${p.functionSelector}  ${actions.map(txActionName).join(", ")}`);
  }
}
console.log(metaBypass ? "!! a META action is granted: the 24h review can be bypassed" : "no META (signed) actions granted: the 24h review cannot be skipped");

console.log("\n== requests");
for (const [name, r] of Object.entries(d.requests)) {
  const rec = await gc.getTransaction(BigInt(r.txId), addr("REFEREE"));
  const left = rec.releaseTime > now ? `${((Number(rec.releaseTime - now)) / 3600).toFixed(2)}h left` : "READY";
  console.log(
    `${name.padEnd(9)} txId ${r.txId}  ${TX_STATUS_NAMES[rec.status] ?? rec.status}  ${formatEther(BigInt(r.valueWei))} ETH -> ${r.payee}  release ${r.releaseTimeUtc} (${left})`,
  );
}

async function expectRevert(label: string, from: Address, fn: string, args: unknown[]) {
  try {
    await pub.simulateContract({ address: treasury!, abi: guardControllerAbi, functionName: fn as never, args: args as never, account: from });
    console.log(`${label}: would SUCCEED`);
  } catch (e) {
    const x = explainError(e);
    console.log(`${label}: reverts ${x.errorName} ${JSON.stringify(x.args, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
  }
}

console.log("\n== simulated (no tx sent)");
const prize = d.requests.prize;
if (prize?.status === "pending") {
  await expectRevert("COUNCIL1 approves prize now", addr("COUNCIL1"), "approveTimeLockExecution", [BigInt(prize.txId)]);
}
await expectRevert("AGENT_VOL requests a transfer", addr("AGENT_VOL"), "executeWithTimeLock", [
  addr("AGENT_VOL"), 10n ** 16n, NATIVE, "0x", 0n, NATIVE_TRANSFER_OP,
]);
if (prize?.status === "pending") {
  await expectRevert("REFEREE approves its own request", addr("REFEREE"), "approveTimeLockExecution", [BigInt(prize.txId)]);
}
