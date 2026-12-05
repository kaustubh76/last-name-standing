// Read-only audit of the agent vault policy (src/vault.ts), plus the six refused attempts simulated
// (src/attempts.ts) and their on-chain links once 14-vault-evidence has sent them. Exit 1 on FAIL.
//   npm run vaults
import { TxAction, fromContractValue, getActionsFromBitmap, txActionName } from "@bloxchain/sdk";
import { formatEther, type Address, type Hex } from "viem";
import { attempts } from "../src/attempts.js";
import { loadDeployments } from "../src/deployments.js";
import { addr, etherscanTx, pub } from "../src/env.js";
import { HOUSE_AGENTS } from "../src/league.js";
import { NATIVE, bitmap, roleHash } from "../src/treasury.js";
import { whyRefused } from "../src/tx.js";
import { AGENT_ROLE, BROADCASTER_ROLE, OP_NAME, PLAY, PLAY_ACTIONS, RAA, SEL, reader, type PlayFn } from "../src/vault.js";

const d = loadDeployments();
const owner = addr("DEPLOYER");
const arena = d.league!.arena!.address;
let fails = 0;
const check = (ok: boolean, what: string, note = "") => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${note ? `  (${note})` : ""}`);
};
const lower = (a: string) => a.toLowerCase();
const actionsOf = (b: number | bigint) => getActionsFromBitmap(fromContractValue(b)).map(txActionName).join("+");
const SIGN = Number(bitmap(TxAction.SIGN_META_REQUEST_AND_APPROVE));
const EXEC = Number(bitmap(TxAction.EXECUTE_META_REQUEST_AND_APPROVE));
const SYSTEM_ROLES = ["OWNER_ROLE", "BROADCASTER_ROLE", "RECOVERY_ROLE"].map((r) => lower(roleHash(r)));

type Perm = { functionSelector: Hex; grantedActionsBitmap: number | bigint };
const permsOf = async (g: ReturnType<typeof reader>, role: Hex) =>
  new Map(((await g.getActiveRolePermissions(role, owner)) as Perm[]).map((p) => [lower(p.functionSelector), Number(p.grantedActionsBitmap)]));

for (const a of HOUSE_AGENTS) {
  const vault = d.accounts[a.vault]!.address;
  const agentKey = addr(a.key);
  const g = reader(vault);
  console.log(`\n== ${a.vault} ${vault}  (agent key ${agentKey}, ${formatEther(await pub.getBalance({ address: vault }))} ETH)`);

  const supported = (await g.getSupportedFunctions(owner)).map(lower);
  for (const fn of Object.keys(PLAY) as PlayFn[]) {
    if (!supported.includes(lower(SEL[fn]))) {
      check(false, `${fn} registered`);
      continue;
    }
    const s = await g.getFunctionSchema(SEL[fn], owner);
    check(
      Number(s.supportedActionsBitmap) === Number(bitmap(...PLAY_ACTIONS)) && s.operationName === OP_NAME && !s.isProtected,
      `${PLAY[fn]} registered: meta request-and-approve only`,
      actionsOf(s.supportedActionsBitmap),
    );
    const targets = (await g.getFunctionWhitelistTargets(SEL[fn], owner)).map(lower);
    check(targets.length === 1 && targets[0] === lower(arena), `${fn} may target the Arena only`, targets.join(","));
  }

  const roles = (await g.getSupportedRoles(owner)).map(lower);
  const agentRole = lower(roleHash(AGENT_ROLE));
  check(roles.length === 4 && roles.includes(agentRole), "roles: OWNER, BROADCASTER, RECOVERY + LNS_AGENT, nothing else", `${roles.length} roles`);
  if (roles.includes(agentRole)) {
    const ws = (await g.getAuthorizedWallets(roleHash(AGENT_ROLE), owner)).map(lower);
    check(ws.length === 1 && ws[0] === lower(agentKey), "LNS_AGENT = [agent key]", ws.join(","));
    const p = await permsOf(g, roleHash(AGENT_ROLE));
    const want = [RAA, SEL.commit, SEL.reveal].map(lower);
    check(
      p.size === 3 && want.every((s) => p.get(s) === SIGN),
      "LNS_AGENT may only SIGN request-and-approve, for commit/reveal",
      [...p].map(([s, b]) => `${s}:${actionsOf(b)}`).join(" "),
    );
  }
  const keyRoles = (await g.getWalletRoles(agentKey, owner)).map(lower);
  check(keyRoles.length === 1 && keyRoles[0] === agentRole, "agent key holds no other role");

  const relay = await permsOf(g, BROADCASTER_ROLE);
  check(relay.get(lower(SEL.commit)) === EXEC && relay.get(lower(SEL.reveal)) === EXEC, "broadcaster may relay commit/reveal (EXECUTE only)");

  // Nobody may move native ETH, and no custom role carries anything beyond the policy.
  let native = false;
  let approveBypass = false;
  for (const r of roles) {
    for (const [sel, b] of await permsOf(g, r as Hex)) {
      if (sel === lower(NATIVE)) native = true;
      const names = actionsOf(b);
      if (!SYSTEM_ROLES.includes(r) && (names.includes("SIGN_META_APPROVE") || names.includes("SIGN_META_CANCEL"))) approveBypass = true;
    }
  }
  check(!native, "no role holds any native-transfer right");
  check(!approveBypass, "no custom role holds SIGN_META_APPROVE/CANCEL");
  console.log(`      agent signer nonce ${await g.getSignerNonce(agentKey, owner)}`);
}

console.log("\n== refused attempts (simulated now; link once sent by vaults:evidence)");
for (const at of attempts(d)) {
  const why = await whyRefused(addr(at.sender), at.to, await at.data(), at.abi);
  const sent = d.evidence?.[at.label];
  check(why?.error === at.expect, `${at.label}: ${at.what}`, why ? `${why.error} ${why.args}` : "would SUCCEED");
  if (sent) console.log(`      on-chain: ${etherscanTx(sent.tx)}`);
}

console.log(`\n${fails === 0 ? "ALL PASS" : `${fails} FAIL`}`);
if (fails) process.exitCode = 1;
