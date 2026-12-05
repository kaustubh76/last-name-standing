// Finds the round id that proves each feed's price at time t, and cross-checks it against the
// compiled ChainlinkRoundOracle via a deployless eth_call (no deployment, no gas).
//   npm run oracle:find              # t = now - 1h
//   npm run oracle:find -- -600      # t = now - 10 min
//   npm run oracle:find -- 1796440000
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { decodeFunctionResult, encodeFunctionData, formatUnits, type Hex } from "viem";
import { REPO_ROOT, pub } from "../src/env.js";
import { FEEDS, findRoundAt } from "../src/chainlink.js";

const arg = process.argv[2] ?? "-3600";
const now = BigInt(Math.floor(Date.now() / 1000));
const t = arg.startsWith("-") ? now + BigInt(arg) : BigInt(arg);
console.log(`t = ${t} (${new Date(Number(t) * 1000).toISOString()})\n`);

const priceAtAbi = [
  {
    type: "function",
    name: "priceAt",
    stateMutability: "view",
    inputs: [
      { name: "feed", type: "address" },
      { name: "t", type: "uint256" },
      { name: "roundId", type: "uint80" },
    ],
    outputs: [{ name: "answer", type: "int256" }],
  },
] as const;

// Runtime check with the real contract code, executed deploylessly by the RPC.
const artifact = JSON.parse(
  readFileSync(resolve(REPO_ROOT, "contracts/out/ChainlinkRoundOracle.sol/ChainlinkRoundOracle.json"), "utf8"),
) as { bytecode: { object: Hex } };

for (const [name, feed] of Object.entries(FEEDS)) {
  const proof = await findRoundAt(pub, feed, t);
  if (!proof) {
    console.log(`${name}: no round at or after t yet (not published)`);
    continue;
  }
  const { data } = await pub.call({
    code: artifact.bytecode.object,
    data: encodeFunctionData({ abi: priceAtAbi, functionName: "priceAt", args: [feed, t, proof.roundId] }),
  });
  const onchain = decodeFunctionResult({ abi: priceAtAbi, functionName: "priceAt", data: data! });
  const agrees = onchain === proof.answer;
  console.log(
    `${name}: round ${proof.roundId} (agg ${proof.roundId & ((1n << 64n) - 1n)})  price ${formatUnits(proof.answer, 8)}\n` +
      `  proof: prev.updatedAt ${proof.prevUpdatedAt} < t ${t} <= updatedAt ${proof.updatedAt}` +
      ` (+${proof.updatedAt - t}s after t)\n` +
      `  ChainlinkRoundOracle.priceAt (deployless eth_call): ${agrees ? "AGREES" : `DISAGREES (${onchain})`}`,
  );
  if (!agrees) process.exitCode = 1;
}
