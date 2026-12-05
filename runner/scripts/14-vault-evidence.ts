// Sends each refused attempt (src/attempts.ts) as a real transaction, so every refusal has an
// Etherscan link. Each one is simulated first and must fail with exactly the expected error.
// Skips attempts already recorded. Run after 13-vaults.
//   npm run vaults:evidence
import { attempts } from "../src/attempts.js";
import { loadDeployments, saveDeployments } from "../src/deployments.js";
import { addr, wallet } from "../src/env.js";
import { sendRejected } from "../src/tx.js";

const d = loadDeployments();
if (!d.vaults?.["vault-vol"]?.rbacTx && !process.env.FORCE) throw new Error("install the vault policy first: npm run vaults:config");
d.evidence ??= {};

for (const at of attempts(d)) {
  if (d.evidence[at.label]) {
    console.log(`= ${at.label}: ${d.evidence[at.label]!.error} (recorded)`);
    continue;
  }
  const r = await sendRejected(wallet(at.sender), at.to, await at.data(), at.expect, at.abi, `${at.label}: ${at.what}`);
  d.evidence[at.label] = {
    what: at.what,
    from: addr(at.sender),
    ...(at.signer ? { signer: addr(at.signer) } : {}),
    to: at.to,
    error: r.error,
    args: r.args,
    tx: r.hash,
  };
  saveDeployments(d);
}
console.log("\nAll refusals are on-chain. Audit with: npm run vaults");
