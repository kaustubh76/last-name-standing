// Registers the parent name (subregistry L, NO resolver, then the owner burns its repoint rights)
// and each house agent's own identity name (owned by the agent key, its own resolver).
// ETHRegistrar flow: commit -> wait >= 60 s -> register, paying MockUSDC (public mint).
// FAST_FORWARD=1 (anvil rehearsal only) advances chain time instead of sleeping.
import { keccak256, toHex, zeroAddress, type Address, type Hex } from "viem";
import { A } from "../src/artifacts.js";
import { loadDeployments, saveDeployments, type NameRecord } from "../src/deployments.js";
import { ENS, RR, grants, labelId, rcall, resolverInit, saltFor } from "../src/ens.js";
import { addr, pub, wallet } from "../src/env.js";
import { HOUSE_AGENTS, NAME_DURATION, PARENT, PARENT_LABEL } from "../src/league.js";
import { hasCode, read, send, waitForCode } from "../src/tx.js";

const w = wallet("DEPLOYER");
const deployer = addr("DEPLOYER");
const d = loadDeployments();
const L = d.league?.registryL?.address;
if (!L) throw new Error("run 10-league first");
d.names ??= {};

const REGISTERED = 2;
const reg = A.Registrar().abi;
const ethReg = A.Registry().abi;

interface Want {
  key: string;
  label: string;
  owner: Address;
  subregistry: Address;
  resolver: Address;
  duration: bigint;
}

// Identity resolvers: controlled by the agent key alone (the deployer gets no role).
async function identityResolver(identity: string, agentKey: Address): Promise<Address> {
  const name = `${identity}.eth`;
  const salt = saltFor(`${name}:resolver:v1`);
  const r = await read<Address>(ENS.VERIFIABLE_FACTORY, A.Factory().abi, "predictProxyAddress", [deployer, salt]);
  if (await hasCode(r)) return r;
  const calls = [
    rcall.setAddress(name, 60n, agentKey),
    rcall.setText(name, "description", `House forecasting agent in Last Name Standing (${PARENT}). Its own name: it outlives any league credential.`),
  ];
  await send(
    w,
    {
      address: ENS.VERIFIABLE_FACTORY,
      abi: A.Factory().abi,
      functionName: "deployProxy",
      args: [ENS.PERMISSIONED_RESOLVER_IMPL, salt, resolverInit(grants([agentKey, RR.ALL_ROLES]), calls)],
    },
    `resolver for ${name}`,
  );
  await waitForCode(r);
  return r;
}

const wants: Want[] = [
  { key: "parent", label: PARENT_LABEL, owner: deployer, subregistry: L, resolver: zeroAddress, duration: NAME_DURATION.parent },
];
for (const a of HOUSE_AGENTS) {
  const key = addr(a.key);
  wants.push({
    key: a.identity,
    label: a.identity,
    owner: key,
    subregistry: zeroAddress,
    resolver: await identityResolver(a.identity, key),
    duration: NAME_DURATION.identity,
  });
}

// Which still need registering?
const todo: Want[] = [];
for (const n of wants) {
  const status = await read<number>(ENS.ETH_REGISTRY, ethReg, "getStatus", [labelId(n.label)]);
  if (status === REGISTERED) {
    const owner = await read<Address>(ENS.ETH_REGISTRY, ethReg, "getOwner", [labelId(n.label)]);
    if (owner.toLowerCase() !== n.owner.toLowerCase()) throw new Error(`${n.label}.eth is taken by ${owner}`);
    console.log(`= ${n.label}.eth already registered`);
    continue;
  }
  todo.push(n);
}

if (todo.length) {
  // Pay: mint MockUSDC (public faucet-style mint), approve the registrar.
  let total = 0n;
  for (const n of todo) {
    const [base, premium] = await read<[bigint, bigint]>(ENS.ETH_REGISTRAR, reg, "getRegisterPrice", [n.label, n.duration, ENS.MOCK_USDC]);
    total += base + premium;
  }
  const bal = await read<bigint>(ENS.MOCK_USDC, A.ERC20().abi, "balanceOf", [deployer]);
  if (bal < total) await send(w, { address: ENS.MOCK_USDC, abi: A.ERC20().abi, functionName: "mint", args: [deployer, total * 2n] }, `mint ${total * 2n} MockUSDC`);
  const allowance = await read<bigint>(ENS.MOCK_USDC, A.ERC20().abi, "allowance", [deployer, ENS.ETH_REGISTRAR]);
  if (allowance < total) await send(w, { address: ENS.MOCK_USDC, abi: A.ERC20().abi, functionName: "approve", args: [ENS.ETH_REGISTRAR, total * 2n] }, "approve registrar");

  for (const n of todo) {
    const secret: Hex = d.names[n.key]?.secret ?? keccak256(toHex(`${n.label}:${Date.now()}:${Math.random()}`));
    const commitment = await read<Hex>(ENS.ETH_REGISTRAR, reg, "makeCommitment", [n.label, n.owner, secret, n.subregistry, n.resolver, n.duration, toHex(0, { size: 32 })]);
    const rec: NameRecord = { name: `${n.label}.eth`, owner: n.owner, subregistry: n.subregistry, resolver: n.resolver, secret };
    d.names[n.key] = rec;
    saveDeployments(d); // persist the secret BEFORE committing
    rec.commitTx = await send(w, { address: ENS.ETH_REGISTRAR, abi: reg, functionName: "commit", args: [commitment] }, `commit ${n.label}.eth`);
    saveDeployments(d);
  }

  if (process.env.FAST_FORWARD === "1") {
    await pub.request({ method: "evm_increaseTime" as never, params: [61] as never });
    await pub.request({ method: "evm_mine" as never, params: [] as never });
  } else {
    console.log("  waiting 65 s (ETHRegistrar MIN_COMMITMENT_AGE = 60 s)…");
    await new Promise((r) => setTimeout(r, 65_000));
  }

  for (const n of todo) {
    const rec = d.names[n.key]!;
    rec.registerTx = await send(
      w,
      {
        address: ENS.ETH_REGISTRAR,
        abi: reg,
        functionName: "register",
        args: [n.label, n.owner, rec.secret, n.subregistry, n.resolver, n.duration, ENS.MOCK_USDC, toHex(0, { size: 32 })],
      },
      `register ${n.label}.eth`,
    );
    saveDeployments(d);
  }
}

// Burn the parent owner's power to repoint the tree (subregistry / resolver, and their admins).
const repoint = RR.SET_SUBREGISTRY | RR.ADMIN(RR.SET_SUBREGISTRY) | RR.SET_RESOLVER | RR.ADMIN(RR.SET_RESOLVER);
const parentId = labelId(PARENT_LABEL);
const held = await read<bigint>(ENS.ETH_REGISTRY, ethReg, "roles", [parentId, deployer]);
if ((held & repoint) !== 0n) {
  d.names.parent!.burnTx = await send(
    w,
    { address: ENS.ETH_REGISTRY, abi: ethReg, functionName: "revokeRoles", args: [parentId, repoint, deployer] },
    `${PARENT}: owner gives up repoint rights`,
  );
  saveDeployments(d);
}
console.log(`\n${PARENT} -> L ${L}, no resolver; repoint rights burnt. Identities: ${HOUSE_AGENTS.map((a) => `${a.identity}.eth`).join(", ")}`);
