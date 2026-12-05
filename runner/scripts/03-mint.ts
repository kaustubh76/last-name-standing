// Mints the league's 5 governed accounts from the official BasicFactory (owner = DEPLOYER).
// Idempotent: accounts already recorded in deployments/sepolia.json are skipped.
import { BasicFactory, waitForTransactionAndAssertInner } from "@bloxchain/sdk";
import { formatEther } from "viem";
import { addr, chain, etherscanAddr, etherscanTx, mintGasLimit, officialMint, pub, TIMELOCK_SEC, wallet } from "../src/env.js";
import { loadDeployments, saveDeployments } from "../src/deployments.js";

export const ACCOUNT_NAMES = ["treasury", "vault-vol", "vault-mom", "vault-half", "vault-llm"] as const;

const deployer = addr("DEPLOYER");
const broadcaster = addr("BROADCASTER");
const recovery = addr("RECOVERY");

const factory = new BasicFactory(pub, wallet("DEPLOYER"), officialMint.factory, chain, mintGasLimit);
const impl = await factory.implementation();
if (impl.toLowerCase() !== officialMint.implementation.toLowerCase()) {
  throw new Error(`factory implementation ${impl} != official ${officialMint.implementation}`);
}
console.log(`factory ${officialMint.factory} (impl ${impl}), send gas limit ${mintGasLimit}`);
console.log(`deployer ${deployer} balance ${formatEther(await pub.getBalance({ address: deployer }))} ETH`);

const d = loadDeployments();
for (const name of ACCOUNT_NAMES) {
  if (d.accounts[name]) {
    console.log(`= ${name.padEnd(10)} ${d.accounts[name].address} (already minted)`);
    continue;
  }
  const res = await factory.cloneBlox(
    { initialOwner: deployer, broadcaster, recovery, timeLockPeriodSec: TIMELOCK_SEC },
    // Skip the eth_call pre-flight: public RPCs cap call gas at 50M, below the ~77M a mint
    // uses on Sepolia since Glamsterdam. Sent with the official 100M limit.
    { from: deployer, simulationMode: "skip" },
  );
  const receipt = await waitForTransactionAndAssertInner(pub, res.hash);
  const clone = factory.cloneAddressFromReceipt(receipt);
  if (!clone) throw new Error(`no BloxCloned log in ${res.hash}`);
  d.accounts[name] = {
    address: clone,
    mintTx: res.hash,
    owner: deployer,
    broadcaster,
    recovery,
    timeLockSec: TIMELOCK_SEC.toString(),
  };
  saveDeployments(d); // persist after every mint
  await new Promise((r) => setTimeout(r, 4000)); // stay under free-RPC rate limits
  console.log(`+ ${name.padEnd(10)} ${clone}  gasUsed ${receipt.gasUsed}  ${etherscanTx(res.hash)}`);
}

for (const name of ACCOUNT_NAMES) {
  const a = d.accounts[name]!.address;
  if (!(await factory.isClone(a))) throw new Error(`${name} ${a} is not a clone of the official factory`);
}
console.log(`\nall ${ACCOUNT_NAMES.length} accounts are official clones. Treasury: ${etherscanAddr(d.accounts.treasury!.address)}`);
