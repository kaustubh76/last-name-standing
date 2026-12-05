// League contracts (once): ChainlinkRoundOracle, Arena (+ its Eliminator), registry L under the
// parent name, and the PrizePool bound to the Arena. Idempotent.
import { zeroAddress, type Address, type Hex } from "viem";
import { A } from "../src/artifacts.js";
import { FEEDS } from "../src/chainlink.js";
import { loadDeployments, saveDeployments } from "../src/deployments.js";
import { ENS, RR, grants, saltFor, userRegistryInit } from "../src/ens.js";
import { addr, wallet } from "../src/env.js";
import { PARENT } from "../src/league.js";
import { deploy, hasCode, read, send, waitForCode } from "../src/tx.js";

const w = wallet("DEPLOYER");
const deployer = addr("DEPLOYER");
const d = loadDeployments();
d.league ??= { parent: PARENT };
if (d.league.parent !== PARENT) throw new Error(`deployments are for ${d.league.parent}, not ${PARENT}`);
console.log(`league for ${PARENT}, deployer ${deployer}`);

if (!d.league.oracle) {
  const r = await deploy(w, A.Oracle(), [], "ChainlinkRoundOracle");
  d.league.oracle = { address: r.address, deployTx: r.hash };
  saveDeployments(d);
}

if (!d.league.arena) {
  const r = await deploy(w, A.Arena(), [PARENT, d.league.oracle.address, FEEDS.ETH_USD, FEEDS.BTC_USD], "Arena");
  const eliminator = await read<Address>(r.address, A.Arena().abi, "eliminator");
  d.league.arena = { address: r.address, eliminator, deployTx: r.hash };
  saveDeployments(d);
  console.log(`    eliminator ${eliminator}`);
}

if (!d.league.registryL) {
  const salt = saltFor(`${PARENT}:L:v1`);
  const L = await read<Address>(ENS.VERIFIABLE_FACTORY, A.Factory().abi, "predictProxyAddress", [deployer, salt]);
  let tx: Hex = "0x";
  if (!(await hasCode(L))) {
    // The deployer may only REGISTER under L (s0, s1, hof). No repoint, no upgrade, ever.
    tx = await send(
      w,
      {
        address: ENS.VERIFIABLE_FACTORY,
        abi: A.Factory().abi,
        functionName: "deployProxy",
        args: [ENS.USER_REGISTRY_IMPL, salt, userRegistryInit(grants([deployer, RR.REGISTRAR]))],
      },
      `registry L ${L}`,
    );
    await waitForCode(L);
  }
  d.league.registryL = { address: L, deployTx: tx };
  saveDeployments(d);
}

const pool = d.prizePool?.address;
if (!pool) throw new Error("PrizePool missing (Step 1)");
const bound = await read<Address>(pool, A.PrizePool().abi, "arena");
if (bound === zeroAddress) {
  d.league.prizePoolBindTx = await send(
    w,
    { address: pool, abi: A.PrizePool().abi, functionName: "bindArena", args: [d.league.arena.address] },
    "PrizePool.bindArena",
  );
  saveDeployments(d);
} else if (bound.toLowerCase() !== d.league.arena.address.toLowerCase()) {
  throw new Error(`PrizePool already bound to ${bound}`);
}

console.log(`\noracle ${d.league.oracle.address}\narena ${d.league.arena.address}\nL ${d.league.registryL.address}`);
