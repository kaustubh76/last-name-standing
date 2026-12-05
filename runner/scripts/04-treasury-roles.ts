// Configures the Treasury's REFEREE and COUNCIL roles in ONE RuntimeRBAC batch:
// signed by the owner (DEPLOYER), submitted by the broadcaster (the only path the account accepts).
import {
  GuardController,
  MetaTransactionSigner,
  RoleConfigActionType,
  RUNTIME_RBAC_FUNCTION_SELECTORS as RB,
  RUNTIME_RBAC_OPERATION_TYPES,
  RuntimeRBAC,
  TxAction,
  encodeAddFunctionToRole,
  encodeAddWallet,
  encodeCreateRole,
  resolveHandlerForSelectors,
  roleConfigBatchExecutionParams,
  waitForTransactionAndAssertInner,
  type RoleConfigAction,
  type TxParams,
} from "@bloxchain/sdk";
import { zeroAddress } from "viem";
import { BLOX_GAS, addr, chain, etherscanTx, privateKey, pub, wallet } from "../src/env.js";
import { loadDeployments, requireAccount, saveDeployments } from "../src/deployments.js";
import { COUNCIL, REFEREE, TREASURY_GRANTS, bitmap, roleHash } from "../src/treasury.js";

const d = loadDeployments();
const treasury = requireAccount(d, "treasury").address;
const deployer = addr("DEPLOYER");
const broadcaster = addr("BROADCASTER");
const wallets = { [REFEREE]: [addr("REFEREE")], [COUNCIL]: [addr("COUNCIL1"), addr("COUNCIL2")] };

// Reads on a governed account are permissioned: read as the owner.
const asOwner = new RuntimeRBAC(pub, wallet("DEPLOYER"), treasury, chain, deployer);
const supported = (await asOwner.getSupportedRoles(deployer)).map((h) => h.toLowerCase());
if (supported.includes(roleHash(REFEREE).toLowerCase()) && supported.includes(roleHash(COUNCIL).toLowerCase())) {
  console.log("REFEREE and COUNCIL already exist on the Treasury; nothing to do. Run `npm run status`.");
  process.exit(0);
}

// handlerForSelectors comes from each selector's on-chain schema, never guessed.
const reader = new GuardController(pub, undefined, treasury, chain, deployer);
const actions: RoleConfigAction[] = [
  { actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(pub, zeroAddress, REFEREE, 1n) },
  { actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(pub, zeroAddress, COUNCIL, 2n) },
];
for (const [role, ws] of Object.entries(wallets)) {
  for (const w of ws) {
    actions.push({ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(pub, zeroAddress, roleHash(role), w) });
  }
}
for (const g of TREASURY_GRANTS) {
  const handlerForSelectors = await resolveHandlerForSelectors(reader, g.selector);
  const grantedActionsBitmap = bitmap(...g.actions);
  console.log(`grant ${g.role.padEnd(8)} ${g.selector} bitmap=${grantedActionsBitmap} handlers=[${handlerForSelectors.join(",")}]`);
  actions.push({
    actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
    data: encodeAddFunctionToRole(pub, zeroAddress, roleHash(g.role), {
      functionSelector: g.selector,
      grantedActionsBitmap,
      handlerForSelectors,
    }),
  });
}

const txParams: TxParams = {
  requester: deployer,
  target: treasury,
  value: 0n,
  gasLimit: 0n,
  operationType: RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH,
  executionSelector: RB.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
  executionParams: roleConfigBatchExecutionParams(pub, zeroAddress, actions),
};
// deadline is a DURATION here (the contract adds block.timestamp); maxGasPrice 0 = no cap.
const metaTxParams = await asOwner.createMetaTxParams(
  treasury,
  RB.ROLE_CONFIG_BATCH_META_SELECTOR,
  TxAction.SIGN_META_REQUEST_AND_APPROVE,
  1800n,
  0n,
  deployer,
);
const signer = new MetaTransactionSigner(pub, wallet("DEPLOYER"), treasury, chain);
const signed = await signer.createSignedMetaTransactionForNew(txParams, metaTxParams, deployer, privateKey("DEPLOYER"));

const asBroadcaster = new RuntimeRBAC(pub, wallet("BROADCASTER"), treasury, chain, broadcaster);
const res = await asBroadcaster.roleConfigBatchRequestAndApprove(signed, { from: broadcaster, gas: BLOX_GAS });
await waitForTransactionAndAssertInner(pub, res.hash);
console.log(`\nroles configured (${actions.length} actions)  ${etherscanTx(res.hash)}`);

d.treasuryRoles = { configTx: res.hash, roles: wallets };
saveDeployments(d);
