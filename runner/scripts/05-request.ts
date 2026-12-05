// Treasury prize requests through the 24h time-lock.
//   npm run request -- create prize      REFEREE: 0.05 ETH -> PrizePool (the real prize)
//   npm run request -- create mismatch   REFEREE: 0.05 ETH -> 0x…dEaD (cancelled on camera)
//   npm run request -- create fresh      REFEREE: 0.05 ETH -> PrizePool (for the "early approve rejected" beat)
//   npm run request -- approve <name|txId>   COUNCIL1
//   npm run request -- cancel  <name|txId>   COUNCIL2
import { GuardController, txIdFromReceipt, waitForTransactionAndAssertInner } from "@bloxchain/sdk";
import { formatEther, parseEther, type Address } from "viem";
import { BLOX_GAS, addr, chain, etherscanTx, pub, wallet } from "../src/env.js";
import { loadDeployments, requireAccount, saveDeployments, type RequestRecord } from "../src/deployments.js";
import { NATIVE, NATIVE_TRANSFER_OP } from "../src/treasury.js";

const DEAD: Address = "0x000000000000000000000000000000000000dEaD";
const PRIZE = parseEther(process.env.PRIZE_ETH ?? "0.05");
const PAYEE_GAS = 100_000n; // PrizePool.receive() only emits an event

const [cmd, arg] = process.argv.slice(2);
const d = loadDeployments();
const treasury = requireAccount(d, "treasury").address;

function resolveTxId(nameOrId: string | undefined): { name?: string; txId: bigint } {
  if (!nameOrId) throw new Error("give a request name (prize|mismatch|fresh) or a txId");
  if (/^\d+$/.test(nameOrId)) return { txId: BigInt(nameOrId) };
  const r = d.requests[nameOrId];
  if (!r) throw new Error(`no request named "${nameOrId}" in deployments`);
  return { name: nameOrId, txId: BigInt(r.txId) };
}

if (cmd === "create") {
  const name = arg;
  if (!name || !["prize", "mismatch", "fresh"].includes(name)) throw new Error("create prize|mismatch|fresh");
  if (d.requests[name]?.status === "pending" && name !== "fresh") {
    console.log(`request "${name}" already pending as txId ${d.requests[name].txId}`);
    process.exit(0);
  }
  const payee = name === "mismatch" ? DEAD : d.prizePool?.address;
  if (!payee) throw new Error("PrizePool not deployed/recorded yet");

  const referee = addr("REFEREE");
  const gc = new GuardController(pub, wallet("REFEREE"), treasury, chain, referee);
  const res = await gc.executeWithTimeLock(payee, PRIZE, NATIVE, "0x", PAYEE_GAS, NATIVE_TRANSFER_OP, { from: referee, gas: BLOX_GAS });
  const receipt = await waitForTransactionAndAssertInner(pub, res.hash);
  const txId = txIdFromReceipt(receipt, { address: treasury });
  if (txId === undefined) throw new Error(`no TransactionEvent in ${res.hash}`);
  // Public RPCs are load-balanced: a read right after the receipt can hit a lagging node and
  // return an empty record. Retry until the release time is set.
  let rec = await gc.getTransaction(txId, referee);
  for (let i = 0; rec.releaseTime === 0n && i < 10; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    rec = await gc.getTransaction(txId, referee);
  }
  if (rec.releaseTime === 0n) throw new Error(`txId ${txId}: release time still 0 after retries`);

  const record: RequestRecord = {
    txId: txId.toString(),
    payee,
    valueWei: PRIZE.toString(),
    requester: referee,
    requestTx: res.hash,
    releaseTime: rec.releaseTime.toString(),
    releaseTimeUtc: new Date(Number(rec.releaseTime) * 1000).toISOString(),
    status: "pending",
  };
  d.requests[name] = record;
  saveDeployments(d);
  console.log(`requested "${name}": txId ${txId}, ${formatEther(PRIZE)} ETH -> ${payee}`);
  console.log(`release ${record.releaseTimeUtc}  ${etherscanTx(res.hash)}`);
} else if (cmd === "approve" || cmd === "cancel") {
  const { name, txId } = resolveTxId(arg);
  const role = cmd === "approve" ? "COUNCIL1" : "COUNCIL2";
  const who = addr(role);
  const gc = new GuardController(pub, wallet(role), treasury, chain, who);
  const res =
    cmd === "approve"
      ? await gc.approveTimeLockExecution(txId, { from: who, gas: BLOX_GAS })
      : await gc.cancelTimeLockExecution(txId, { from: who, gas: BLOX_GAS });
  await waitForTransactionAndAssertInner(pub, res.hash);
  if (name) {
    d.requests[name]!.status = cmd === "approve" ? "approved" : "cancelled";
    d.requests[name]!.resolveTx = res.hash;
    saveDeployments(d);
  }
  console.log(`${cmd === "approve" ? "approved" : "cancelled"} txId ${txId} as ${role}  ${etherscanTx(res.hash)}`);
} else {
  console.log("usage: create prize|mismatch|fresh | approve <name|txId> | cancel <name|txId>");
  process.exit(1);
}
