// Brings each agent's ENSIP-26 `agent-context` record in season <n> in line with src/league.ts.
// DEPLOYER keeps exactly this setter (descriptive records only, granted in 12-season); it holds no
// root role on the resolvers. Only sends when a record differs.
//   npm run context -- 0
import { decodeFunctionResult, encodeFunctionData, parseAbi, type Address, type Hex } from "viem";
import { A } from "../src/artifacts.js";
import { loadDeployments } from "../src/deployments.js";
import { ENS, dnsEncode, namehash } from "../src/ens.js";
import { wallet } from "../src/env.js";
import { HOUSE_AGENTS } from "../src/league.js";
import { read, send } from "../src/tx.js";

const n = process.argv[2] ?? "0";
const season = loadDeployments().seasons?.[n];
if (!season) throw new Error(`season ${n} not deployed`);
const textAbi = parseAbi(["function text(bytes32 node, string key) view returns (string)"]);

for (const rec of season.agents) {
  const want = HOUSE_AGENTS.find((a) => a.label === rec.label)?.context;
  if (!want) continue;
  const [result] = await read<[Hex, Address]>(ENS.UNIVERSAL_RESOLVER, A.UR().abi, "resolve", [
    dnsEncode(rec.name),
    encodeFunctionData({ abi: textAbi, functionName: "text", args: [namehash(rec.name), "agent-context"] }),
  ]);
  const have = decodeFunctionResult({ abi: textAbi, functionName: "text", data: result });
  if (have === want) {
    console.log(`= ${rec.name} agent-context up to date`);
    continue;
  }
  await send(wallet("DEPLOYER"), { address: rec.resolver, abi: A.Resolver().abi, functionName: "setText", args: [dnsEncode(rec.name), "agent-context", want] }, `${rec.name} agent-context -> "${want}"`);
}
