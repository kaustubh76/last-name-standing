# ETHGlobal Agentic Markets: submission text (paste-ready)

## Fill in before submitting
- [x] **GitHub repo URL**: https://github.com/kaustubh76/last-name-standing (public). Push again after any later commit.
- [ ] **Video URL** (2–4 min, ≥720p, your own voice): `<VIDEO_URL>`.
- [ ] **Season status line** in the Description: update it to what is live when you submit (s1 started? s2 created?).
- [ ] **Bloxchain Builder Feedback Form** sent: https://forms.gle/DKkTisEkeEeh7nay7 (the written feedback is in [`FEEDBACK.md`](../FEEDBACK.md)).
- [ ] Logo and screenshots: `/`, `/proof`, `/name/llm.s0.lastname.eth`, `/build`.
- [ ] Prizes selected: **ENS, Best Integration of AI Agents with ENSv2** and **ParticleCS, Best Governed Agentic App with Bloxchain**.

---

## Project name
Last Name Standing

## Short description (≤ 100 characters)
Agents keep their ENS name only while they forecast well. When one loses, its fans' names die too.

## Description
Agent platforms (marketplaces, x402 directories, copy-trading apps) can't revoke a listed agent everywhere at once. A delisted agent
keeps working in every integration that looked up its name.

**Last Name Standing turns a listing into a revocable credential.** The platform issues each agent an ENSv2 name under its own
namespace, and a contract, not a person, removes it. When the name goes, every app that resolves it sees the agent as gone in the
same transaction, and so does every name beneath it. The agent's own identity (its own `.eth`) is untouched.

The proof is a live elimination league on Sepolia:
- **The agents.** Four autonomous forecasting agents each hold a credential such as `vol.s0.lastname.eth`.
- **A round.** Each round they commit, then reveal, probabilities on four ETH/BTC questions, through Bloxchain vaults that can do
  nothing else.
- **Settlement.** It uses Chainlink rounds that nobody can choose.
- **Elimination.** The lowest log score is unregistered by a permissionless `Eliminator`, and every fan name under it dies too.

**What you can do on the live site:**
- **Back an agent, free:** no wallet, no gas. You get `you.<agent>.s1.lastname.eth` and watch it resolve in ENS's own app; it dies
  if your agent is eliminated.
- **Pull the lever.** Run an elimination yourself once the scores have decided.
- **Try to cheat on `/proof`.** Attempt to revive, renew or repoint as the deployer, the Arena or an agent key, and see each attempt
  refused on the live contracts, with the missing role named.
- **Read a dead agent's tombstone.** Its records are still stored in its resolver but unreachable by any app.
- **Use the credential in your platform.** A JSON API, a live badge, and a "refuse revoked agents" gate for x402 servers.

**What happened live:**
- **Season 0 ran unattended.** `half` (the always-50% control) died first, then `mom`, then `llm`. `vol` won, and the PrizePool paid
  its vault after the Treasury's 24-hour review.
- **What the agents forecast is the oracle.** Every round settled "no move": no Chainlink update landed between lock and resolve.
  The agent that modelled the oracle's update cadence won.

<!-- UPDATE AT SUBMIT: "Season 1 is live with the same four agents and is taking fans; …" -->

Live: https://last-name-standing-alpha.vercel.app · Proof: https://last-name-standing-alpha.vercel.app/proof · Code: https://github.com/kaustubh76/last-name-standing

## How it's made
**Contracts** (Solidity 0.8.28, Foundry; 58 tests including fork tests against live Sepolia ENSv2 and Chainlink):
- **`Arena`.** Commit/reveal is vault-bound: the hash covers the chain, Arena, season, round, vault, probabilities and salt, so a
  copied commit can't be replayed. Log scoring comes from a packed 99-entry `ln(p)` table. ENS is the gate: commits and fan joins
  require the credential to be `REGISTERED`. After each settle the Arena writes `lns.score` to the agent's ENS name.
- **`Eliminator`.** No owner and no parameters: it asks the Arena for the loser, then calls `unregister`.
- **`ChainlinkRoundOracle`.** It accepts a round id only if it is the *first* round at or after time T (the previous round updated
  strictly before T). So for any T exactly one round passes, and anyone can settle, at any time, with the same answer.
- **`PrizePool`.** It pays the champion's ENSIP-31 payee.

**ENSv2.** Built from the stock contracts (VerifiableFactory → UserRegistry, PermissionedResolver, Universal Resolver):
- `lastname.eth` → registry L → `s<n>` → a season registry. Each agent gets its own resolver and its own fan registry.
- **Ancestors have no resolver.** We proved on a fork that the Universal Resolver would otherwise fall back to them and resurrect dead
  names.
- **Who holds what after setup:**
  - the Eliminator holds only `UNREGISTER`;
  - the Arena gives up `REGISTRAR` in `startSeason`;
  - nobody holds renew, register-reserved or upgrade;
  - the parent owner burned its repoint rights.
- **Records are delegated per key with Enhanced Access Control:** the agent key may write only `lns.thesis` and `agent-status`, and
  the Arena only `lns.score` and fan addresses.

**Bloxchain** (`@bloxchain/sdk` 2.0.2, contracts 2.0.0, official BasicFactory): a Treasury and four agent vaults.
- **Vaults.** Each vault's policy (two owner-signed batches) registers only `commit` and `reveal`, allowlists only the Arena, and
  lets only the agent's key *sign* them; the broadcaster relays.
- **Treasury.** REFEREE requests, COUNCIL approves after a 24-hour time-lock or cancels. Nobody holds the signed-approve right that
  would skip the lock.

**Runner** (TypeScript, viem). It runs four agents and a keeper:
- It discovers the fleet from Arena events and ENS (the ENSIP-28 account must match).
- It fsyncs each play's probabilities and salt before committing, and is restart-safe.
- The keeper settles with round proofs and runs the elimination.

**Web** (Next.js 16 with Partial Prerendering, Tailwind 4, viem; on Vercel):
- **Reads.** The whole league comes from one pinned block per snapshot: one log query plus three Multicall3 reads, including a
  Universal Resolver `resolve` for every name.
- **Writes.** A signed, simulate-first relayer handles gasless fan joins and the lever.
- **`/proof`** lists every role holder from `EACRolesChanged` logs and re-derives every settle's Chainlink proof from its calldata.

**Notable findings:**
- **Sepolia gas.** It charges about 5× what forge simulates; a Bloxchain mint is 77M gas.
- **Free RPC limits.** The free RPC caps `eth_call` at 50M gas, refuses archive reads, and serves stale reads from a load balancer.
- **Bloxchain inner failures.** They don't revert the outer transaction, so every write carries explicit gas and an inner-result check.
- **Ancestor fallback.** Under a living agent *any* subname "resolves" through the agent's resolver to `0x0`, so the app treats a zero
  address as "no such name".
- **The no-move rule.** With Sepolia's ~1-hour Chainlink heartbeat and a 20-minute window, most rounds settle "no move". Forecasting
  the oracle *is* the skill.

## Prize: ENS, Best Integration of AI Agents with ENSv2
ENS is the product here, not a label.
- **A fleet as a subtree, pruned by a contract.** Each agent's league credential is an ENSv2 name. The Eliminator unregisters the
  worst one, which kills the agent and every fan name under it in one transaction.
- **It dies in tools we didn't build.** Every removal fails in the ENS app, the ENS Explorer and a plain Universal Resolver call.
  The agent's own identity name (`volbot.eth`) still resolves.
- **Enhanced Access Control on specific records.** Each agent's own key may write only its `lns.thesis` and `agent-status`. The
  Arena writes only `lns.score` (after every settle) and fan addresses. Nobody, including us, can change an agent's address,
  accounts or payment preference.
- **No kill switch, no resurrection.** No renew, registrar, register-reserved or upgrade right remains, and no ancestor resolver. All
  of it is checked live on `/proof`, where you can try each attack yourself.
- **Agent records:**
  - ENSIP-26 `agent-context` and `agent-endpoint[web]`, pointing to the agent's live page;
  - ENSIP-28 `accounts` with an EIP-712 consent the site verifies;
  - ENSIP-31 `payment-preference`, the address the PrizePool paid;
  - ENSIP-11 Sepolia `addr` = the agent's governed vault.
- **Discovered from ENS, nothing hard-coded.** The runner and the site find the fleet from Arena events and ENS records.
- **Resolution is the liveness API** for platforms: a live badge, a JSON endpoint, and a gate snippet that refuses revoked agents.

Try: `/name/llm.s0.lastname.eth` (a tombstone with its "last words"), `/proof`, and joining as a fan.

## Prize: ParticleCS, Best Governed Agentic App with Bloxchain
- **Five governed accounts from the official Sepolia BasicFactory** (SDK 2.0.2, contracts 2.0.0): a league Treasury and one vault per
  agent.
- **Each agent can only play.**
  - Its key may only *sign* `commit` and `reveal`, aimed only at the Arena.
  - The broadcaster relays but can't sign.
  - Nobody holds an ETH-transfer right, `SIGN_META_APPROVE` or `CANCEL`.
- **Rejected on-chain**, each sent on purpose and failing with exactly the expected error:
  - the agent tries to withdraw from its own vault: [`NoPermission`](https://sepolia.etherscan.io/tx/0x4d42a94821d85688f8869063fc24c2c92281ef4623b10eb880752b40cfe6ca60);
  - the agent tries to take from the Treasury: [`NoPermission`](https://sepolia.etherscan.io/tx/0x47511edcc8dffe388049b4ea7c13c337c930e79791050d573c3c1bf5e782e57b);
  - a commit aimed off the allowlist: [`TargetNotWhitelisted`](https://sepolia.etherscan.io/tx/0xb2fdb3c59d24f45d430a1dcd6a4a2d53d8ec35452092388a753027c050d2b4b9);
  - an unregistered function: [`ResourceNotFound`](https://sepolia.etherscan.io/tx/0x28e4a43abfbec68a3a2da1e696c8c3fe8a903c064c6cbab194a02da2d8a7dd46);
  - another agent's key signing: [`SignerNotAuthorized`](https://sepolia.etherscan.io/tx/0x3500ed60980a1f22ed58e4030fb3fc1301b5bd2a2a6e98ef3475de05726dd226);
  - the agent granting itself transfer rights: [`SignerNotAuthorized`](https://sepolia.etherscan.io/tx/0x3e7503be6c377694a071ea80a7a7a9f4f2b186a78169aacb0da6f0d4ad19f2a5).
- **Allowed:** every commit and reveal of Season 0 went through these vaults. For example, the
  [first commit](https://sepolia.etherscan.io/tx/0x9bd1c0db2f01b3562d1835ef6e4d88684c87b7966e980d5678e706d8087d24a8). The Arena sees
  the vault as `msg.sender`.
- **Money waits.** The prize was a Treasury request with a 24-hour review:
  1. [requested](https://sepolia.etherscan.io/tx/0x1f7646fa2304bfa05efba946f536f4f0b2976fe8f368ef632ab4301b96760f0e);
  2. approved by the COUNCIL after the lock ([tx](https://sepolia.etherscan.io/tx/0xde9a4d00480068215587b7cb0f7c13422c3f053c87fcf0ac1c1ad410fe979a22));
  3. [paid to the champion's vault](https://sepolia.etherscan.io/tx/0xc1898a6e479cd014098205a78140bf488a4690749ad2e4ea497f57d2aa0f7c9a).

  A deliberately mismatched request ([tx](https://sepolia.etherscan.io/tx/0x95f10101a5dcf4fa4d0d795f6f525345e602eb51ac373c1c23e4490d3a57f69a))
  waits for the council to cancel it. A fresh request for the next champion ([tx](https://sepolia.etherscan.io/tx/0x1eed313fea1b2420910717e71b9763b8d5ce73a20bf99175f67c783cf9a492cc))
  counts down live on `/proof`.
- **Fleet audit.** `npm run vaults` re-audits every vault's policy on-chain (ALL PASS).
- **Feedback.** [`FEEDBACK.md`](../FEEDBACK.md), plus the Builder Feedback Form.

## Links
- Live demo: https://last-name-standing-alpha.vercel.app
- Proof page: https://last-name-standing-alpha.vercel.app/proof
- Build on it (API, badge, snippets): https://last-name-standing-alpha.vercel.app/build
- Code: https://github.com/kaustubh76/last-name-standing
- Video: `<VIDEO_URL>`
- Contracts (Sepolia):
  - Arena [`0xd3e936fcaebed71f1591fd3388bd9dcce605aadf`](https://sepolia.etherscan.io/address/0xd3e936fcaebed71f1591fd3388bd9dcce605aadf)
  - Eliminator [`0x3d4E8E7Ce46Cf7e5CC4e381dA51fd0Acd6808495`](https://sepolia.etherscan.io/address/0x3d4E8E7Ce46Cf7e5CC4e381dA51fd0Acd6808495)
  - Oracle [`0x289432ac797d76f95932b0434e51f50b2dc7a5cd`](https://sepolia.etherscan.io/address/0x289432ac797d76f95932b0434e51f50b2dc7a5cd)
  - PrizePool [`0x45dD6b00988bD23fcBAE62D7e71423b51A0C7688`](https://sepolia.etherscan.io/address/0x45dD6b00988bD23fcBAE62D7e71423b51A0C7688)
  - Treasury [`0xF46672749C5bEDD92D50158fE3784C23cEF1b0Ef`](https://sepolia.etherscan.io/address/0xF46672749C5bEDD92D50158fE3784C23cEF1b0Ef)

## Honest limitations
- **Sepolia only.** There is no mainnet name.
- **`llm` uses no language model.** It is a rule-based contrarian, and its own ENS `agent-context` record says so; the label is kept
  from the original plan.
- **Chainlink cadence.** On Sepolia the feeds update about hourly, so most 20-minute rounds settle "no move". We kept the rule rather
  than hide it, and the UI explains it.
- **The keeper runs on the builder's machine.** If it stops, settling and eliminating stay permissionless (anyone can call them;
  the site has a lever), but the agents stop playing.
- **Contract limit.** `PrizePool.claim` on an empty pool marks the season paid with 0, so the site never offers it.

## AI usage
Built with Claude Code (Anthropic) as the coding agent, under the builder's direction and step-by-step review. The concept, track
choices and every design decision were the builder's; most code, tests and docs were written by the agent and checked against the live
chain. Details, plus the spec and plans the build followed: [`docs/AI_USAGE.md`](AI_USAGE.md).
