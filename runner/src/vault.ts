// Governed agent vaults (Step 6). One source of truth for the policy each vault carries, used by
// 13-vaults (install), vaults (audit) and the runner (every agent commit/reveal goes through here).
//
// An agent's key can make its vault do exactly two things, commit and reveal on the Arena, and only
// by signing a meta-transaction that the broadcaster relays:
//   relay right:  BROADCASTER_ROLE has EXECUTE_META_REQUEST_AND_APPROVE on commit/reveal
//   sign right:   LNS_AGENT (one wallet: the agent key) has SIGN_META_REQUEST_AND_APPROVE on
//                 requestAndApproveExecution + commit + reveal
//   target:       commit/reveal are allowlisted for the Arena only
// No SIGN_META_APPROVE/CANCEL and no native-transfer right for anyone. The Arena has no payable
// function, so a signed call with value can't move ETH out of the vault either.
import {
  ALL_ERROR_ABI,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as GC,
  GUARD_CONTROLLER_OPERATION_TYPES,
  GuardConfigActionType,
  GuardController,
  MetaTransactionSigner,
  RUNTIME_RBAC_FUNCTION_SELECTORS as RB,
  RUNTIME_RBAC_OPERATION_TYPES,
  RoleConfigActionType,
  RuntimeRBAC,
  TxAction,
  encodeAddFunctionToRole,
  encodeAddTargetToWhitelist,
  encodeAddWallet,
  encodeCreateRole,
  encodeRegisterFunction,
  explainError,
  guardConfigBatchExecutionParams,
  readInnerOutcomes,
  resolveHandlerForSelectors,
  roleConfigBatchExecutionParams,
  waitForTransactionAndAssertInner,
  type GuardConfigAction,
  type MetaTransaction,
  type RoleConfigAction,
  type TxParams,
} from "@bloxchain/sdk";
import { basicAccountAbi } from "@bloxchain/sdk/abi";
import {
  encodeFunctionData,
  getAbiItem,
  keccak256,
  toBytes,
  toFunctionSelector,
  zeroAddress,
  type Abi,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { A } from "./artifacts.js";
import { BLOX_GAS, addr, chain, etherscanTx, privateKey, pub, wallet, type Role } from "./env.js";
import { bitmap, roleHash } from "./treasury.js";

export const AGENT_ROLE = "LNS_AGENT";
export const OP_NAME = "LNS_PLAY";
export const OP_TYPE: Hex = keccak256(toBytes(OP_NAME));
export const BROADCASTER_ROLE: Hex = keccak256(toBytes("BROADCASTER_ROLE"));
export const RAA = GC.REQUEST_AND_APPROVE_EXECUTION_SELECTOR as Hex;
/** Meta-tx validity in seconds from chain time. Commit windows are 300 s. */
export const META_TX_TTL = 300n;

/** The only two functions a vault may call, as registered on the vault. */
export const PLAY = {
  commit: "commit(uint256,uint256,bytes32)",
  reveal: "reveal(uint256,uint256,uint8[4],bytes32)",
} as const;
export type PlayFn = keyof typeof PLAY;
export const PLAY_ACTIONS = [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE];

// A typo in a signature would register the wrong selector: check both against the compiled Arena.
export const SEL: Record<PlayFn, Hex> = { commit: toFunctionSelector(PLAY.commit), reveal: toFunctionSelector(PLAY.reveal) };
for (const fn of Object.keys(PLAY) as PlayFn[]) {
  const compiled = toFunctionSelector(getAbiItem({ abi: A.Arena().abi, name: fn }) as never);
  if (compiled !== SEL[fn]) throw new Error(`${PLAY[fn]} is ${SEL[fn]} but the Arena's ${fn} is ${compiled}`);
}

/** The vaults are BasicAccount clones: GuardController + RuntimeRBAC + SecureOwnable. */
export const VAULT_ABI = basicAccountAbi as Abi;

const lower = (a: string) => a.toLowerCase();

/** Reads on a governed account are permissioned: read as the owner. */
export function reader(vault: Address): GuardController {
  return new GuardController(pub, undefined, vault, chain, addr("DEPLOYER"));
}

/** publicnode is load-balanced: a read right after a write can hit a node that is a block behind. */
async function retryStale<T>(what: string, f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i >= 8) throw e;
      console.log(`  (stale read on ${what}, retrying)`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

async function waitUntil(what: string, ok: () => Promise<boolean>) {
  for (let i = 0; i < 20; i++) {
    if (await ok()) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`timed out waiting for ${what}`);
}

// ---------------------------------------------------------------- policy (what is missing)

export async function missingGuardActions(vault: Address, arena: Address): Promise<GuardConfigAction[]> {
  const g = reader(vault);
  const supported = (await g.getSupportedFunctions(addr("DEPLOYER"))).map(lower);
  const out: GuardConfigAction[] = [];
  for (const fn of Object.keys(PLAY) as PlayFn[]) {
    if (!supported.includes(lower(SEL[fn]))) {
      out.push({
        actionType: GuardConfigActionType.REGISTER_FUNCTION,
        data: encodeRegisterFunction(pub, zeroAddress, PLAY[fn], OP_NAME, PLAY_ACTIONS),
      });
    }
  }
  for (const fn of Object.keys(PLAY) as PlayFn[]) {
    const targets = supported.includes(lower(SEL[fn])) ? (await g.getFunctionWhitelistTargets(SEL[fn], addr("DEPLOYER"))).map(lower) : [];
    if (!targets.includes(lower(arena))) {
      out.push({ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, zeroAddress, SEL[fn], arena) });
    }
  }
  return out;
}

async function rolePerms(g: GuardController, role: Hex): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  try {
    for (const p of (await g.getActiveRolePermissions(role, addr("DEPLOYER"))) as { functionSelector: Hex; grantedActionsBitmap: number | bigint }[]) {
      out.set(lower(p.functionSelector), Number(p.grantedActionsBitmap));
    }
  } catch {
    // role does not exist yet
  }
  return out;
}

export async function missingRoleActions(vault: Address, agentKey: Address): Promise<RoleConfigAction[]> {
  const g = reader(vault);
  const agentRole = roleHash(AGENT_ROLE);
  const roles = (await g.getSupportedRoles(addr("DEPLOYER"))).map(lower);
  const out: RoleConfigAction[] = [];
  const exists = roles.includes(lower(agentRole));
  if (!exists) out.push({ actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(pub, zeroAddress, AGENT_ROLE, 1n) });
  const wallets = exists ? (await g.getAuthorizedWallets(agentRole, addr("DEPLOYER"))).map(lower) : [];
  if (!wallets.includes(lower(agentKey))) {
    out.push({ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(pub, zeroAddress, agentRole, agentKey) });
  }

  const grant = async (role: Hex, selector: Hex, action: TxAction) => {
    const handlerForSelectors = await resolveHandlerForSelectors(g, selector); // from the on-chain schema
    out.push({
      actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
      data: encodeAddFunctionToRole(pub, zeroAddress, role, { functionSelector: selector, grantedActionsBitmap: bitmap(action), handlerForSelectors }),
    });
  };
  const agentHas = await rolePerms(g, agentRole);
  for (const sel of [RAA, SEL.commit, SEL.reveal]) {
    if (!agentHas.has(lower(sel))) await grant(agentRole, sel, TxAction.SIGN_META_REQUEST_AND_APPROVE);
  }
  const relayHas = await rolePerms(g, BROADCASTER_ROLE);
  for (const sel of [SEL.commit, SEL.reveal]) {
    if (!relayHas.has(lower(sel))) await grant(BROADCASTER_ROLE, sel, TxAction.EXECUTE_META_REQUEST_AND_APPROVE);
  }
  return out;
}

// ---------------------------------------------------------------- owner-signed config batches

/** Owner (DEPLOYER) signs, broadcaster submits: the only path a governed account accepts for config. */
export async function ownerBatch(vault: Address, kind: "guard" | "rbac", executionParams: Hex): Promise<Hex> {
  const deployer = addr("DEPLOYER");
  const bc = addr("BROADCASTER");
  const s =
    kind === "guard"
      ? { meta: GC.GUARD_CONFIG_BATCH_META_SELECTOR, exec: GC.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR, op: GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH }
      : { meta: RB.ROLE_CONFIG_BATCH_META_SELECTOR, exec: RB.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR, op: RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH };
  const txParams: TxParams = {
    requester: deployer,
    target: vault,
    value: 0n,
    gasLimit: 0n,
    operationType: s.op as Hex,
    executionSelector: s.exec as Hex,
    executionParams,
  };
  const asOwner = new GuardController(pub, wallet("DEPLOYER"), vault, chain, deployer);
  const res = await signAndSubmit("owner batch", async () => {
    const metaTxParams = await asOwner.createMetaTxParams(vault, s.meta as Hex, TxAction.SIGN_META_REQUEST_AND_APPROVE, 1800n, 0n, deployer);
    const signed = await new MetaTransactionSigner(pub, wallet("DEPLOYER"), vault, chain).createSignedMetaTransactionForNew(
      txParams,
      metaTxParams,
      deployer,
      privateKey("DEPLOYER"),
    );
    return kind === "guard"
      ? new GuardController(pub, wallet("BROADCASTER"), vault, chain, bc).guardConfigBatchRequestAndApprove(signed, { from: bc, gas: BLOX_GAS })
      : new RuntimeRBAC(pub, wallet("BROADCASTER"), vault, chain, bc).roleConfigBatchRequestAndApprove(signed, { from: bc, gas: BLOX_GAS });
  });
  await waitForTransactionAndAssertInner(pub, res.hash, { address: vault, abi: ALL_ERROR_ABI });
  return res.hash;
}

/**
 * Signs and submits, re-signing when the SDK's pre-send simulation says InvalidNonce: the signer's
 * nonce was read from a lagging RPC node. A simulation failure means nothing was sent, so a retry
 * can never double-submit.
 */
async function signAndSubmit<T>(what: string, attempt: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await attempt();
    } catch (e) {
      if (i >= 8 || explainError(e).errorName !== "InvalidNonce") throw e;
      console.log(`  (${what}: nonce read from a lagging node, re-signing)`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

export async function installGuard(vault: Address, arena: Address): Promise<Hex | undefined> {
  const actions = await retryStale("guard policy", () => missingGuardActions(vault, arena));
  if (!actions.length) return undefined;
  const hash = await ownerBatch(vault, "guard", guardConfigBatchExecutionParams(pub, zeroAddress, actions));
  // publicnode is load-balanced: wait until reads show the new schemas (the RBAC batch reads them).
  await waitUntil("commit/reveal schemas", async () => (await retryStale("guard policy", () => missingGuardActions(vault, arena))).length === 0);
  return hash;
}

export async function installRoles(vault: Address, agentKey: Address): Promise<Hex | undefined> {
  const actions = await retryStale("role policy", () => missingRoleActions(vault, agentKey));
  if (!actions.length) return undefined;
  const hash = await ownerBatch(vault, "rbac", roleConfigBatchExecutionParams(pub, zeroAddress, actions));
  await waitUntil("LNS_AGENT role", async () => (await retryStale("role policy", () => missingRoleActions(vault, agentKey))).length === 0);
  return hash;
}

// ---------------------------------------------------------------- agent: sign + relay

export interface VaultCall {
  target: Address;
  abi: Abi;
  functionName: string;
  args: readonly unknown[];
  value?: bigint;
}

/** Signs any request-and-approve meta-tx on a vault. Nothing is checked off-chain: the vault decides. */
export async function signMeta(signer: Role, vault: Address, txParams: TxParams, handlerSelector: Hex): Promise<MetaTransaction> {
  const signerAddr = addr(signer);
  const metaTxParams = await reader(vault).createMetaTxParams(vault, handlerSelector, TxAction.SIGN_META_REQUEST_AND_APPROVE, META_TX_TTL, 0n, signerAddr);
  return new MetaTransactionSigner(pub, wallet(signer), vault, chain).createSignedMetaTransactionForNew(txParams, metaTxParams, signerAddr, privateKey(signer));
}

/** The signer signs "vault, call target.fn(args)", for the broadcaster to relay via requestAndApproveExecution. */
export function signVaultCall(signer: Role, vault: Address, call: VaultCall): Promise<MetaTransaction> {
  const data = encodeFunctionData({ abi: call.abi, functionName: call.functionName, args: call.args } as never);
  return signMeta(
    signer,
    vault,
    {
      requester: addr(signer),
      target: call.target,
      value: call.value ?? 0n,
      gasLimit: 0n, // forward all remaining gas to the Arena
      operationType: OP_TYPE,
      executionSelector: data.slice(0, 10) as Hex,
      executionParams: `0x${data.slice(10)}` as Hex,
    },
    RAA,
  );
}

/** The signer signs a role-config batch on a vault (only the owner's signature is accepted). */
export function signRoleBatch(signer: Role, vault: Address, actions: RoleConfigAction[]): Promise<MetaTransaction> {
  return signMeta(
    signer,
    vault,
    {
      requester: addr(signer),
      target: vault,
      value: 0n,
      gasLimit: 0n,
      operationType: RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH as Hex,
      executionSelector: RB.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR as Hex,
      executionParams: roleConfigBatchExecutionParams(pub, zeroAddress, actions),
    },
    RB.ROLE_CONFIG_BATCH_META_SELECTOR as Hex,
  );
}

/** An agent's own play: sign commit/reveal on the Arena from its key. */
export function signPlay(agent: Role, vault: Address, arena: Address, fn: PlayFn, args: readonly unknown[], value = 0n) {
  return signVaultCall(agent, vault, { target: arena, abi: A.Arena().abi, functionName: fn, args, value });
}

export interface Relayed {
  hash: Hex;
  receipt: TransactionReceipt;
  ok: boolean; // the Arena call itself succeeded
  txId?: bigint; // the vault's ledger id for this call
  error?: string; // decoded inner revert when !ok
  args?: unknown;
}

/** Broadcaster submits a signed call. The outer tx can succeed while the Arena call failed: check `ok`. */
export async function relay(vault: Address, metaTx: MetaTransaction): Promise<Relayed> {
  const bc = addr("BROADCASTER");
  const res = await new GuardController(pub, wallet("BROADCASTER"), vault, chain, bc).requestAndApproveExecution(metaTx, { from: bc, gas: BLOX_GAS });
  const receipt = await pub.waitForTransactionReceipt({ hash: res.hash });
  if (receipt.status !== "success") throw new Error(`relay reverted: ${etherscanTx(res.hash)}`);
  const outcomes = readInnerOutcomes(receipt, { address: vault, abi: [...A.Arena().abi, ...ALL_ERROR_ABI] });
  // Judge by the record's status: a revert with no data (e.g. ETH sent to a non-payable function)
  // is FAILED but carries no decodable `failure`.
  const failed = outcomes.find((o) => o.statusName !== "COMPLETED");
  const last = outcomes[outcomes.length - 1];
  return {
    hash: res.hash,
    receipt,
    ok: outcomes.length > 0 && !failed,
    txId: last?.txId,
    error: failed ? (failed.failure?.errorName ?? `${failed.statusName} (no revert data)`) : undefined,
    args: failed?.failure?.args,
  };
}

/** The runner's entry point (Step 7): sign an Arena play and relay it, re-signing on a stale nonce. */
export async function signAndRelay(agent: Role, vault: Address, arena: Address, fn: PlayFn, args: readonly unknown[]): Promise<Relayed> {
  return signAndSubmit(`${agent} ${fn}`, async () => relay(vault, await signPlay(agent, vault, arena, fn, args)));
}

/** Calldata for the broadcaster's requestAndApproveExecution(metaTx): used to send a refused call on purpose. */
export function relayCalldata(metaTx: MetaTransaction): Hex {
  return encodeFunctionData({ abi: VAULT_ABI, functionName: "requestAndApproveExecution", args: [metaTx] } as never);
}

/** Calldata for roleConfigBatchRequestAndApprove(metaTx). */
export function roleBatchCalldata(metaTx: MetaTransaction): Hex {
  return encodeFunctionData({ abi: VAULT_ABI, functionName: "roleConfigBatchRequestAndApprove", args: [metaTx] } as never);
}
