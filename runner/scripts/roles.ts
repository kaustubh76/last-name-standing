// Read-only audit of who holds what (plan section 4.2), plus live resolution through the
// Universal Resolver. Exit code 1 on any FAIL.
//   npm run roles -- 0
import { decodeErrorResult, encodeFunctionData, parseAbi, zeroAddress, type Address, type Hex } from "viem";
import { A } from "../src/artifacts.js";
import { loadDeployments } from "../src/deployments.js";
import { ENS, RR, dnsEncode, labelId, namehash } from "../src/ens.js";
import { addr } from "../src/env.js";
import { PARENT, PARENT_LABEL } from "../src/league.js";
import { read } from "../src/tx.js";

const n = process.argv[2] ?? "0";
const d = loadDeployments();
const deployer = addr("DEPLOYER");
const arena = d.league!.arena!.address;
const elim = d.league!.arena!.eliminator;
const L = d.league!.registryL!.address;
const season = d.seasons?.[n];
if (!season) throw new Error(`season ${n} not deployed`);
const Reg = A.Registry().abi;
const Res = A.Resolver().abi;
const Ar = A.Arena().abi;
let fails = 0;

function check(ok: boolean, what: string, note = "") {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${note ? `  (${note})` : ""}`);
}

const profiles = parseAbi([
  "function addr(bytes32) view returns (address)",
  "function addr(bytes32,uint256) view returns (bytes)",
  "function text(bytes32,string) view returns (string)",
]);
async function resolveAddr(name: string): Promise<{ ok: true; a: Address } | { ok: false; err: string }> {
  try {
    const [result] = await read<[Hex, Address]>(ENS.UNIVERSAL_RESOLVER, A.UR().abi, "resolve", [
      dnsEncode(name),
      encodeFunctionData({ abi: profiles, functionName: "addr", args: [namehash(name)] }),
    ]);
    return { ok: true, a: `0x${result.slice(26, 66)}` as Address };
  } catch (e) {
    const data = (e as { cause?: { data?: Hex; raw?: Hex } }).cause?.raw ?? (e as { cause?: { data?: Hex } }).cause?.data;
    let err = "revert";
    try {
      if (data) err = decodeErrorResult({ abi: A.UR().abi, data }).errorName;
    } catch {}
    return { ok: false, err };
  }
}

console.log(`== ${PARENT}`);
const parentId = labelId(PARENT_LABEL);
check((await read<number>(ENS.ETH_REGISTRY, Reg, "getStatus", [parentId])) === 2, `${PARENT} registered`);
check((await read<Address>(ENS.ETH_REGISTRY, Reg, "getSubregistry", [PARENT_LABEL])).toLowerCase() === L.toLowerCase(), `${PARENT} -> registry L`);
check((await read<Address>(ENS.ETH_REGISTRY, Reg, "getResolver", [PARENT_LABEL])) === zeroAddress, `${PARENT} has NO resolver`);
const repoint = RR.SET_SUBREGISTRY | RR.ADMIN(RR.SET_SUBREGISTRY) | RR.SET_RESOLVER | RR.ADMIN(RR.SET_RESOLVER);
check(((await read<bigint>(ENS.ETH_REGISTRY, Reg, "roles", [parentId, deployer])) & repoint) === 0n, `owner cannot repoint ${PARENT}`);

console.log(`\n== registry L ${L}`);
check((await read<bigint>(L, Reg, "roles", [0n, deployer])) === RR.REGISTRAR, "deployer: REGISTRAR only (no repoint, no upgrade)");
check((await read<Address>(L, Reg, "getSubregistry", [season.label])).toLowerCase() === season.registry.toLowerCase(), `${season.label} -> season registry`);
check((await read<Address>(L, Reg, "getResolver", [season.label])) === zeroAddress, `${season.label} has NO resolver`);

console.log(`\n== season registry ${season.label} ${season.registry}`);
const S = season.registry;
const phase = (await read<{ phase: number }>(arena, Ar, "seasonInfo", [BigInt(n)])).phase;
const phaseName = ["NONE", "SETUP", "LIVE", "FINISHED"][phase];
check((await read<bigint>(S, Reg, "roles", [0n, elim])) === RR.UNREGISTER, "Eliminator: UNREGISTER only");
const arenaRoles = await read<bigint>(S, Reg, "roles", [0n, arena]);
if (phase === 1) check(arenaRoles === (RR.REGISTRAR | RR.ADMIN(RR.REGISTRAR)), "Arena: REGISTRAR (+admin)", "expected until startSeason");
else check(arenaRoles === 0n, "Arena: no role (gave it up at start)");
check((await read<bigint>(S, Reg, "roles", [0n, deployer])) === 0n, "deployer: no role");

console.log(`\n== agents (season phase ${phaseName})`);
for (const a of season.agents) {
  check((await read<bigint>(a.resolver, Res, "roles", [0n, deployer])) === 0n, `${a.label}: setup key holds no root role on its resolver`);
  check((await read<bigint>(a.fanRegistry, Reg, "roles", [0n, arena])) === RR.REGISTRAR, `${a.label}: fan registry: Arena REGISTRAR only`);
  const r = await resolveAddr(a.name);
  const alive = (await read<number>(S, Reg, "getStatus", [labelId(a.label)])) === 2;
  if (alive) check(r.ok && r.a.toLowerCase() === a.vault.toLowerCase(), `${a.name} -> vault ${a.vault}`);
  else check(!r.ok, `${a.name} is dead`, r.ok ? "still resolves!" : r.err);
}

console.log("\n== identities and ancestors");
for (const [key, nm] of Object.entries(d.names ?? {})) {
  if (key === "parent") continue;
  const r = await resolveAddr(nm.name);
  check(r.ok && r.a.toLowerCase() === nm.owner.toLowerCase(), `${nm.name} -> agent key ${nm.owner}`);
}
for (const anc of [PARENT, `${season.label}.${PARENT}`]) {
  const r = await resolveAddr(anc);
  check(!r.ok, `${anc} does not resolve (no ancestor resolver to fall back on)`, r.ok ? `resolves to ${r.a}` : r.err);
}

console.log(`\n${fails === 0 ? "ALL PASS" : `${fails} FAIL`}`);
if (fails) process.exitCode = 1;
