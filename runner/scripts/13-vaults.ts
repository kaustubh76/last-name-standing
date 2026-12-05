// Installs the agent policy on each house agent's vault (src/vault.ts): two owner-signed batches,
// both submitted by the broadcaster.
//   guard: register commit/reveal (meta request-and-approve only), allowlist the Arena for both
//   rbac:  LNS_AGENT = [agent key] may SIGN; the broadcaster may EXECUTE (relay)
// Idempotent: builds only the actions still missing, so a re-run sends nothing.
//   npm run vaults:config
import { loadDeployments, saveDeployments } from "../src/deployments.js";
import { addr, etherscanTx } from "../src/env.js";
import { HOUSE_AGENTS } from "../src/league.js";
import { installGuard, installRoles } from "../src/vault.js";

const d = loadDeployments();
const arena = d.league?.arena?.address;
if (!arena) throw new Error("Arena not deployed (Step 5)");
d.vaults ??= {};

for (const a of HOUSE_AGENTS) {
  const vault = d.accounts[a.vault]?.address;
  if (!vault) throw new Error(`${a.vault} not minted (Step 1)`);
  const agentKey = addr(a.key);
  const rec = (d.vaults[a.vault] ??= { agentKey });
  if (rec.agentKey.toLowerCase() !== agentKey.toLowerCase()) throw new Error(`${a.vault} is recorded for ${rec.agentKey}, not ${agentKey}`);
  console.log(`${a.vault} ${vault}  agent key ${agentKey}`);

  const guardTx = await installGuard(vault, arena);
  if (guardTx) {
    rec.guardTx = guardTx;
    saveDeployments(d);
    console.log(`  ✓ commit/reveal registered, Arena allowlisted  ${etherscanTx(guardTx)}`);
  } else console.log("  = commit/reveal registered, Arena allowlisted");

  const rbacTx = await installRoles(vault, agentKey);
  if (rbacTx) {
    rec.rbacTx = rbacTx;
    saveDeployments(d);
    console.log(`  ✓ LNS_AGENT = agent key (sign); broadcaster may relay  ${etherscanTx(rbacTx)}`);
  } else console.log("  = LNS_AGENT and relay rights in place");
}
console.log("\nAudit with: npm run vaults");
