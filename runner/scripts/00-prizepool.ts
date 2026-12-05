// Records the PrizePool that `forge script script/DeployPrizePool.s.sol` broadcast, into deployments.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getAddress, type Hex } from "viem";
import { REPO_ROOT, etherscanAddr, pub } from "../src/env.js";
import { loadDeployments, saveDeployments } from "../src/deployments.js";

const run = JSON.parse(
  readFileSync(resolve(REPO_ROOT, "contracts/broadcast/DeployPrizePool.s.sol/11155111/run-latest.json"), "utf8"),
) as { transactions: { contractName: string; contractAddress: string; hash: Hex; arguments?: string[] }[] };

const tx = run.transactions.find((t) => t.contractName === "PrizePool");
if (!tx) throw new Error("no PrizePool in the latest broadcast");
const address = getAddress(tx.contractAddress);
if (!(await pub.getCode({ address }))) throw new Error(`no code at ${address} on this RPC`);

const prize = (await pub.readContract({
  address,
  abi: [{ type: "function", name: "prize", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" }],
  functionName: "prize",
})) as bigint;

const d = loadDeployments();
d.prizePool = { address, deployTx: tx.hash, prizeWei: prize.toString() };
saveDeployments(d);
console.log(`recorded PrizePool ${address} (prize ${prize} wei)  ${etherscanAddr(address)}`);
