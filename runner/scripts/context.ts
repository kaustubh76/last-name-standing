// Brings each living agent's ENSIP-26 records in season <n> in line with src/league.ts:
//   agent-context        the strategy description
//   agent-endpoint[web]  the league site (LNS_WEB_URL): "?join=<label>" while the season takes fans
// DEPLOYER keeps exactly these setters (descriptive records only, granted in 12-season); it holds no
// root role on the resolvers. Only sends when a record differs. Dead names are skipped: nothing
// resolves them any more, so their records can't be read (or matter).
//   LNS_WEB_URL=https://… npm run context -- 1
import { decodeFunctionResult, encodeFunctionData, parseAbi, type Address, type Hex } from "viem";
import { A } from "../src/artifacts.js";
import { loadDeployments } from "../src/deployments.js";
import { ENS, dnsEncode, namehash } from "../src/ens.js";
import { wallet } from "../src/env.js";
import { HOUSE_AGENTS } from "../src/league.js";
import { read, send } from "../src/tx.js";

const n = process.argv[2] ?? "0";
const d = loadDeployments();
const season = d.seasons?.[n];
if (!season) throw new Error(`season ${n} not deployed`);
const web = process.env.LNS_WEB_URL?.replace(/\/+$/, "");
const phase = (await read<{ phase: number }>(d.league!.arena!.address, A.Arena().abi, "seasonInfo", [BigInt(n)])).phase;
const takesFans = phase === 1 || phase === 2; // SETUP or LIVE
const textAbi = parseAbi(["function text(bytes32 node, string key) view returns (string)"]);

async function text(name: string, key: string): Promise<string | undefined> {
  try {
    const [result] = await read<[Hex, Address]>(ENS.UNIVERSAL_RESOLVER, A.UR().abi, "resolve", [
      dnsEncode(name),
      encodeFunctionData({ abi: textAbi, functionName: "text", args: [namehash(name), key] }),
    ]);
    return decodeFunctionResult({ abi: textAbi, functionName: "text", data: result });
  } catch {
    return undefined; // ResolverNotFound: the name is dead
  }
}

for (const rec of season.agents) {
  const want: Record<string, string | undefined> = {
    "agent-context": HOUSE_AGENTS.find((a) => a.label === rec.label)?.context,
    "agent-endpoint[web]": web && (takesFans ? `${web}/?join=${rec.label}` : `${web}/`),
  };
  for (const [key, value] of Object.entries(want)) {
    if (!value) continue;
    const have = await text(rec.name, key);
    if (have === undefined) {
      console.log(`- ${rec.name} no longer resolves: skipped`);
      break;
    }
    if (have === value) {
      console.log(`= ${rec.name} ${key} up to date`);
      continue;
    }
    await send(wallet("DEPLOYER"), { address: rec.resolver, abi: A.Resolver().abi, functionName: "setText", args: [dnsEncode(rec.name), key, value] }, `${rec.name} ${key} -> "${value}"`);
  }
}
