// Joins a fan under a living agent: <fan>.<agent>.<season>.<parent>, resolving to the fan's address.
// Permissionless (Arena.registerFan); the RELAYER key pays the gas, so the fan needs no ETH. When the
// agent is eliminated, the fan's name stops resolving with it.
//   npm run fan -- <season> <agent> <fanLabel> <ownerAddress|new>
import { decodeFunctionResult, encodeFunctionData, getAddress, parseAbi, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { A } from "../src/artifacts.js";
import { loadDeployments, seasonRun, updateDeployments } from "../src/deployments.js";
import { ENS, dnsEncode, namehash } from "../src/ens.js";
import { wallet } from "../src/env.js";
import { read, send } from "../src/tx.js";

const [seasonArg, agent, fanLabel, ownerArg] = process.argv.slice(2);
if (!seasonArg || !agent || !fanLabel || !ownerArg) throw new Error("usage: npm run fan -- <season> <agent> <fanLabel> <ownerAddress|new>");
const n = BigInt(seasonArg);
const owner: Address = ownerArg === "new" ? privateKeyToAccount(generatePrivateKey()).address : getAddress(ownerArg);
const arena = loadDeployments().league!.arena!.address;
const Ar = A.Arena().abi;

if (!(await read<boolean>(arena, Ar, "isValidFanLabel", [fanLabel]))) throw new Error(`"${fanLabel}": 3-32 chars of a-z, 0-9, - (not at the ends)`);
if (await read<boolean>(arena, Ar, "fanJoined", [n, owner])) throw new Error(`${owner} already holds a fan name in season ${n}`);

const tx = await send(wallet("RELAYER"), { address: arena, abi: Ar, functionName: "registerFan", args: [n, agent, fanLabel, owner] }, `fan ${fanLabel} under ${agent} for ${owner}`);

// Find the agent's full name, then check the fan name resolves through the Universal Resolver.
const info = await read<{ agentCount: number }>(arena, Ar, "seasonInfo", [n]);
let name = "";
for (let i = 0; i < info.agentCount; i++) {
  if ((await read<{ label: string }>(arena, Ar, "agentInfo", [n, BigInt(i)])).label === agent) name = `${fanLabel}.${await read<string>(arena, Ar, "agentName", [n, BigInt(i)])}`;
}
const addrAbi = parseAbi(["function addr(bytes32) view returns (address)"]);
// publicnode is load-balanced: a node a block behind returns the zero address, so retry briefly.
let resolved: Address = "0x0000000000000000000000000000000000000000";
for (let i = 0; i < 6 && resolved.toLowerCase() !== owner.toLowerCase(); i++) {
  if (i) await new Promise((r) => setTimeout(r, 2000));
  const [result] = await read<[Hex, Address]>(ENS.UNIVERSAL_RESOLVER, A.UR().abi, "resolve", [dnsEncode(name), encodeFunctionData({ abi: addrAbi, functionName: "addr", args: [namehash(name)] })]);
  resolved = decodeFunctionResult({ abi: addrAbi, functionName: "addr", data: result });
}
console.log(`${name} -> ${resolved} ${resolved.toLowerCase() === owner.toLowerCase() ? "(resolves to the fan)" : "(MISMATCH)"}`);
updateDeployments((d) => (seasonRun(d, n).fans ??= []).push({ name, owner, tx }));
