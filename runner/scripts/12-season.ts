// Builds season <n> under the parent: season registry S_n (Arena may register until start,
// Eliminator may remove), one fan registry and one resolver per house agent (records written at
// initialize; exact setter rights delegated; setup key drops root), `s<n>` in L with NO resolver,
// then the Arena issues each agent's credential. The season stays in SETUP until Step 7 starts it.
//   npm run season -- 0
import { type Address, type Hex } from "viem";
import { A } from "../src/artifacts.js";
import { loadDeployments, saveDeployments, type SeasonAgentRecord } from "../src/deployments.js";
import {
  ENS,
  FAR_EXPIRY,
  PAY_NATIVE_SEPOLIA,
  RR,
  SEPOLIA_COIN,
  accountKey,
  accountsKey,
  consentRecord,
  encodeAddressWord,
  grants,
  labelId,
  rcall,
  resolverInit,
  saltFor,
  userRegistryInit,
} from "../src/ens.js";
import { account, addr, wallet } from "../src/env.js";
import { HOUSE_AGENTS, PARENT, SEASON_DEFAULTS } from "../src/league.js";
import { hasCode, read, send, waitForCode } from "../src/tx.js";

const n = BigInt(process.argv[2] ?? "0");
const sLabel = `s${n}`;
const w = wallet("DEPLOYER");
const deployer = addr("DEPLOYER");
const d = loadDeployments();
const arena = d.league?.arena?.address;
const elim = d.league?.arena?.eliminator;
const L = d.league?.registryL?.address;
if (!arena || !elim || !L) throw new Error("run 10-league first");
d.seasons ??= {};
const Fac = A.Factory().abi;
const Res = A.Resolver().abi;
const Reg = A.Registry().abi;
const Ar = A.Arena().abi;
console.log(`season ${n}: ${sLabel}.${PARENT}`);

async function proxy(tag: string, impl: Address, init: Hex, label: string): Promise<{ address: Address; tx?: Hex }> {
  const salt = saltFor(`${PARENT}:${tag}`);
  const address = await read<Address>(ENS.VERIFIABLE_FACTORY, Fac, "predictProxyAddress", [deployer, salt]);
  if (await hasCode(address)) {
    console.log(`= ${label} ${address}`);
    return { address };
  }
  const tx = await send(w, { address: ENS.VERIFIABLE_FACTORY, abi: Fac, functionName: "deployProxy", args: [impl, salt, init] }, `${label} ${address}`);
  await waitForCode(address);
  return { address, tx };
}

// 1. Season registry: Arena (registrar, until startSeason) + Eliminator (unregister). Nobody else.
const S = await proxy(
  `S${n}:v1`,
  ENS.USER_REGISTRY_IMPL,
  userRegistryInit(grants([arena, RR.REGISTRAR | RR.ADMIN(RR.REGISTRAR)], [elim, RR.UNREGISTER])),
  `season registry ${sLabel}`,
);
const season = (d.seasons[n.toString()] ??= { label: sLabel, registry: S.address, agents: [] });
season.registry = S.address;
season.registryTx ??= S.tx;
saveDeployments(d);

// 2. Per agent: fan registry + resolver with records, then exact setter rights.
for (const a of HOUSE_AGENTS) {
  const name = `${a.label}.${sLabel}.${PARENT}`;
  const vault = d.accounts[a.vault]?.address;
  if (!vault) throw new Error(`${a.vault} not minted`);
  const keyAcct = account(a.key);
  const key = keyAcct.address;

  const fans = await proxy(`S${n}:fans:${a.label}`, ENS.USER_REGISTRY_IMPL, userRegistryInit(grants([arena, RR.REGISTRAR])), `fan registry ${a.label}`);

  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + 365 * 86400);
  const records: Hex[] = [
    rcall.setAddress(name, 60n, vault),
    rcall.setAddress(name, SEPOLIA_COIN, vault), // ENSIP-11: the prize goes to the governed vault
    rcall.setText(name, "agent-context", a.context), // ENSIP-26
    rcall.setText(name, "lns.identity", `${a.identity}.eth`),
    rcall.setData(name, accountsKey, encodeAddressWord(key)), // ENSIP-28
    rcall.setData(name, accountKey(key), await consentRecord(keyAcct, name, expiresAt)),
    rcall.setData(name, "payment-preference", PAY_NATIVE_SEPOLIA), // ENSIP-31
  ];
  const res = await proxy(
    `S${n}:res:${a.label}`,
    ENS.PERMISSIONED_RESOLVER_IMPL,
    resolverInit(grants([deployer, RR.ALL_ROLES]), records),
    `resolver ${a.label}`,
  );

  let rec: SeasonAgentRecord | undefined = season.agents.find((x) => x.label === a.label);
  if (!rec) {
    rec = { label: a.label, name, vault, key, resolver: res.address, fanRegistry: fans.address, resolverTx: res.tx };
    season.agents.push(rec);
    saveDeployments(d);
  }

  const rootRoles = await read<bigint>(res.address, Res, "roles", [0n, deployer]);
  if (rootRoles !== 0n) {
    rec.setupTx = await send(
      w,
      {
        address: res.address,
        abi: Res,
        functionName: "multicall",
        args: [
          [
            rcall.grantAddress(60n, arena), // fan addresses
            rcall.grantText("lns.score", arena),
            rcall.grantText("lns.thesis", key),
            rcall.grantText("agent-status", key),
            rcall.grantText("agent-endpoint[web]", deployer), // descriptive only (set in Step 8)
            rcall.grantText("agent-context", deployer), // descriptive only
            rcall.revokeRoot(RR.ALL_ROLES, deployer),
          ],
        ],
      },
      `resolver ${a.label}: delegate exact setters, setup key drops root`,
    );
    saveDeployments(d);
  }
}

// 3. s<n> in L -> S_n, no resolver.
const REGISTERED = 2;
if ((await read<number>(L, Reg, "getStatus", [labelId(sLabel)])) !== REGISTERED) {
  season.parentEntryTx = await send(w, { address: L, abi: Reg, functionName: "register", args: [sLabel, deployer, S.address, "0x0000000000000000000000000000000000000000", 0n, FAR_EXPIRY] }, `${sLabel}.${PARENT} -> season registry`);
  saveDeployments(d);
}

// 4. The Arena: create the season, issue credentials.
const info = await read<{ phase: number }>(arena, Ar, "seasonInfo", [n]);
if (info.phase === 0) {
  const c = SEASON_DEFAULTS;
  season.createTx = await send(w, { address: arena, abi: Ar, functionName: "createSeason", args: [n, S.address, sLabel, c.commitWindow, c.horizon, c.x1Bps, c.x2Bps] }, `Arena.createSeason(${n})`);
  saveDeployments(d);
}
for (const rec of season.agents) {
  const [found] = await read<[boolean, bigint]>(arena, Ar, "agentIndexOfVault", [n, rec.vault]);
  if (found) continue;
  rec.registerTx = await send(
    w,
    { address: arena, abi: Ar, functionName: "registerAgent", args: [n, rec.label, rec.vault, rec.key, rec.resolver, rec.fanRegistry, rec.vault] },
    `credential ${rec.name}`,
  );
  saveDeployments(d);
}
console.log(`\nseason ${n} in SETUP with ${season.agents.length} agents. Start it in Step 7 (agents running).`);
