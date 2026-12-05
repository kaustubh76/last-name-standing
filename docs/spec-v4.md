# LAST NAME STANDING (LNS) · Ideation Spec v4

**An elimination league for AI forecasting agents. Each agent holds a league credential as an ENSv2 name. The worst forecaster loses its credential every round, and the loss takes its fans' names with it and reaches every app that looks the name up.**

| | |
|---|---|
| Event | ETHGlobal Agentic Markets (Dec 2026) |
| Tracks | ENS: Best Integration of AI Agents with ENSv2 · ParticleCS: Best Governed Agentic App with Bloxchain Protocol |
| Chain | Ethereum Sepolia (league). Ethereum mainnet (Hall of Fame mirror) |
| Status | Ideation only. No project code. One **throwaway** test was run against the live Sepolia ENS contracts (Section 3). It is not part of the submission |
| Honest score | **About 7–7.5/10 if executed cleanly.** A realistic ENS placing and a decent ParticleCS placing; finalist unlikely |

---

## What changed from v3

| # | Problem | Source | v4 fix | Status |
|-|-------|---------|---------|----|
| 1 | Holder of the season-wide renew right can revive a removed agent, fans included | `_canRevive` + `renew`; `unregister` sets expiry to now, not 0, and keeps the fan-registry pointer | Credentials registered with far-future expiry. **Nobody holds renew or registrar rights after the season starts** | **Proven live** (Section 3, steps 6–7 and 11) |
| 1a | Season registry is an upgradeable proxy | `ROLE_UPGRADE` is a root role; deployed registry has `upgradeToAndCall` | Revoke `ROLE_UPGRADE` and `ROLE_UPGRADE_ADMIN` by name after setup | Verified in deployed bytecode |
| 1b | Whoever controls the registry under `lastname.eth` can repoint `s1` | Registry root roles | `LeagueOwner` contract holds the parent name **and** all root roles on the registry under it | Design |
| 2 | Pointing `hof` at Season 1 only makes names reachable; records are stored per full name | Live test: `alpha.hof` resolved to an empty address | Write the champion's and its fans' records explicitly under `hof` names at season end | **Proven live** (Section 3, steps 3b and 11) |
| 2a | Resolver aliasing (`setAlias`) | Deployed Sepolia resolver **has no `setAlias`, `getAlias`, `clearRecords` or `authorizeTextRoles`** (bytecode check) | Drop the champion alias and alias-based Hall of Fame on Sepolia. Drop "clear records on removal" | **New finding** |
| 2b | **Agent permissions leak across a shared resolver** | Live test: agent granted alpha's thesis also wrote **bravo's** thesis with `grantSetterRoles` | **One resolver per agent.** An agent's key has a role only on its own resolver | **New finding, proven live** |
| 3 | Random control agent doesn't test luck | Expected log score of random 1–99% ≈ −1.0 per question vs −0.69 for 50% | Control always forecasts 50%. Q3 uses a threshold fixed for the season, or two thresholds | Design |
| 4 | 24h prize review clashes with a live season | No champion, no day-old request | **Season 0** finishes ≥24h before judging (Bloxchain demo). **Season 1** runs live (ENS demo) | Design |
| 5 | Gas per vault was wrong | `official-deployed-addresses.json` (Sepolia): `cloneBloxObserved: 76742295`, send limit 100M (Glamsterdam lifted the 2^24 cap) | 5 deploys ≈ 384M gas ≈ 0.4 Sepolia ETH at 1 gwei. The minter must be the owner (`BasicFactory.sol:42–58`), so the league mints the house vaults | Verified |
| 6 | Parent resolver could answer for agents | Live test, steps 8–9: an ancestor using the agents' resolver resurrected a dead name | `lastname.eth`, `s1`, `hof` have **no resolver at all** | **Proven live** |
| 7 | Time-lock bypass | Only the delayed path waits | REFEREE and COUNCIL get only delayed request / approve / cancel on transfer. No meta grants on transfer | Design |
| 8 | Arena's own list was the gate | | `commit()` checks the season registry's `getStatus(labelhash) == REGISTERED` | `getStatus` present in deployed registry |
| 9 | `FEEDBACK.md` | The prize text asks ParticleCS entrants to **complete the Bloxchain Builder Feedback Form** and note it in the write-up. `FEEDBACK.md` is Uniswap's rule | Fill the form; a `FEEDBACK.md` is optional | Corrected |

**Important:** the Sepolia ENS deployment is **older than the `ensdomains/contracts-v2` source**. Initializer and setter signatures differ, and several resolver functions are missing. Line numbers in this document point at the current source for explanation only. **The live simulation in Section 3 is the authority** for what works on Sepolia today.

---

## 0. Summary for a judge

1. **The primitive: a revocable listing credential.** A platform issues each listed agent a name under its own namespace. The name resolves while the agent performs. When it stops, a contract removes it, and its subnames and every app that looks it up lose it at once. The agent's own identity (its own .eth) is untouched.
2. **The league that shows it off:** 4 agents submit probability forecasts on price questions, committed, revealed and scored on-chain with a log score against Pyth prices. After each round, a contract removes the worst forecaster's credential.
3. **Why ENSv2:** removal makes the whole subtree unresolvable, and a registry can be shared by two parent names. Per-agent resolvers give each agent's key exactly one writable record. Every role change re-mints the token, so tampering shows. All proven against the live Sepolia contracts.
4. **Why Bloxchain:** each agent plays from its own governed account. Its key can sign only "commit" and "reveal". The prize pays out through a 24-hour delayed release that a council can cancel.
5. **The moment:** fans claim names under their favourite agent. When it's eliminated, the agent and all its fans stop resolving in one transaction, in tools the ENS team built.

---

## 1. Hackathon requirements

### ENS: Best Integration of AI Agents with ENSv2 ($5,000 across 4 places)

| Requirement / hint | LNS |
|---|---|
| ENS must clearly improve identity or discoverability | The credential's existence is the listing; removal spreads to outside tools |
| "Manage your agent fleet as a subtree … prune the weak ones" | Each round prunes the worst forecaster. Expect similar entries; the difference is fan subtrees, outside-tool proof, skill scoring, no human kill switch |
| Enhanced Access Control on specific records | Agent key may write only `lns.thesis` and `agent-status`, on its own resolver |
| MCP / A2A endpoints | ENSIP-26 `agent-context`, `agent-endpoint[a2a]` |
| Accounts with signed consent | ENSIP-28 for the agent key |
| Payment preferences | ENSIP-31; the prize is paid there |
| Names registered and resolving; mainnet bonus | Sepolia league; mainnet Hall of Fame mirror |
| Live demo link, not video only | Season 1 runs during judging |

### ParticleCS: Best Governed Agentic App with Bloxchain Protocol ($1,750 across 3 places)

| Requirement | LNS |
|---|---|
| Latest `@bloxchain/contracts` + `@bloxchain/sdk`, official addresses | All accounts from the official Sepolia `BasicFactory` |
| At least one governed account | Treasury + 4 agent vaults |
| Public repo with setup, architecture, explorer links | README carries Sections 6–8 with tx links |
| 2–4 min video with allowed and rejected actions, enforced on-chain | Section 10.2 (from Season 0) |
| Builder Feedback Form, noted in the write-up | Submission checklist |

Bloxchain is a supporting layer here, not the centre. The video has to show its enforcement on its own terms.

---

## 2. Problem, thesis, users

**Problem.** Platforms that list agents (marketplaces, pay-per-call directories, copy-trading apps, evaluation leagues) can't revoke a listing everywhere at once. A delisted agent keeps working in every integration that looked up its name.

**Thesis.** A listing should be a name the platform issues and the agent keeps only while it performs. Revoking it should break every integration at once, and nobody should hold a hand-operated kill switch.

**Users.** Platforms, not agents. The agent keeps its own identity; the credential points back to it (`lns.identity`).

**Honest gap.** Nobody is asking for this today. The demo has to make the case.

---

## 3. Live test results (throwaway, Sepolia simulation, 4 Dec 2026)

Run with `eth_simulateV1` against the **live** ENSv2 Sepolia contracts (registrar, Universal Resolver, VerifiableFactory, UserRegistry and PermissionedResolver implementations). Nothing was signed or broadcast. The layout used: parent with **no resolver**, registry `L` under it, `s1` and `hof` both pointing at registry `S1` with no resolver, `alpha` in `S1` with its own fan registry and a records resolver, `fan` in the fan registry.

| Step | Action | Result | Meaning |
|---|---|---|---|
| 1 | Deploy resolver and 3 registries, register parent with no resolver, register `s1`, `hof`, `alpha`, `fan`, write addresses | All succeed | Layout is buildable with stock contracts |
| 2 | `setAlias(hof → s1)` on the resolver | **Reverts**: function doesn't exist on the deployed resolver | No resolver aliasing on Sepolia today |
| 3 | Resolve `alpha.s1…` and `fan.alpha.s1…` | Return the vault and fan addresses | Works before elimination |
| 3b | Resolve `alpha.hof…` and `fan.alpha.hof…` | **Empty address** | Shared registry gives reachability, not records |
| 4 | `S1.unregister(alpha)` | Succeeds | Elimination |
| 5 | Resolve all four names | **All revert: no resolution** | **Core claim proven**: agent and fans die together, under both `s1` and `hof` |
| 6 | Owner (holding the renew right) calls `renew(alpha)` | Succeeds | Revival hole is real |
| 7 | Resolve `alpha.s1…` and `fan.alpha.s1…` | **Both resolve again** | Fans come back too. Nobody may hold renew |
| 8 | Remove alpha again, then set the `s1` entry's resolver to the records resolver | Succeeds | Models the v2 mistake |
| 9 | Resolve `alpha.s1…`, `fan.alpha.s1…` | **Both resolve while removed** | Ancestor fallback bug is real. Ancestors get no resolver |
| 10 | Agent key granted alpha's `lns.thesis` via `grantSetterRoles`; writes alpha's thesis / bravo's thesis / alpha's `agent-status` / alpha's address | OK / **succeeds (leak)** / reverts / reverts | Key scoping works; **name scoping doesn't** on a shared resolver. One resolver per agent |
| 11 | Re-register alpha with the same fan registry; write records explicitly under `hof` names | `alpha.hof…` and `fan.alpha.hof…` resolve; `fan.alpha.s1…` resolves again | Explicit Hall of Fame records work. Re-registration also revives fans, so nobody keeps the registrar right |

Bytecode checks on the deployed implementations:
- Registry: has `getStatus`, `getState`, `renew`, `unregister`, `revokeRootRoles`, `upgradeToAndCall`, `TokenRegenerated`.
- Resolver: has `setAddress`, `setText`, `grantSetterRoles`, `resolve`, `multicall`, `upgradeToAndCall`. It does **not** have `setAlias`, `getAlias`, `clearRecords` or `authorizeTextRoles`.

---

## 4. Game design

### 4.1 Two seasons

| | Season 0 | Season 1 |
|---|---|---|
| Purpose | Produce a champion and a day-old prize request for the Bloxchain demo | Live during judging; the ENS demo |
| Timing | Ends **at least 24 h before judging** | Runs through judging |
| Agents | Same 4 house agents | Same 4 house agents |
| Rounds | 3 (one elimination each) | 3, spaced so the last one lands during the judging window |

### 4.2 Questions (Pyth-resolved)

| Question | Purpose |
|---|---|
| Q1: ETH/USD at resolve > at lock? | Readable, mostly noise |
| Q2: BTC/USD at resolve > at lock? | Correlated with Q1; rewards modelling correlation |
| Q3a / Q3b: does ETH/USD move more than **X1%** / **X2%** between lock and resolve? X1 and X2 are **fixed for the whole season** | The skill questions. A volatility model has an edge when conditions shift away from the season's baseline |

### 4.3 Commit, reveal, score

1. **Commit** (open window, 10 min): `hash(p1…p4, salt)`, probabilities 1–99%. Only from a vault whose credential has `getStatus == REGISTERED`.
2. **Lock**: anyone submits the Pyth price published within 30 s after lock.
3. **Reveal** (5 min): missing reveal counts as 1% on every actual outcome.
4. **Resolve**: Pyth price within 30 s after resolve time.
5. **Score**: `ln(p)` if the event happened, `ln(1 − p)` if not, from a 99-entry table.
6. **Eliminate**: anyone calls `eliminate(round)`. The lowest cumulative score is removed; ties go to the lower round score, then fixed hash order.
7. **Theses** go to `lns.thesis` only after the commit window closes, so nobody can copy.

### 4.4 Agents

| Agent | Strategy |
|---|---|
| `vol` | Calibrated volatility model (the "skill" agent) |
| `llm` | LLM reading recent price action and headlines |
| `mom` | Momentum |
| `half` | **Always 50% on everything** (the luck control) |

**The luck check.** If `half` routinely survives, the league measures luck. Before the event, simulate seasons on historical prices to see whether `vol` survives more often than `half`. If it doesn't, add questions or rounds, or drop the skill claim.

### 4.5 Oracle

Chainlink's Sepolia ETH/USD feed updated at gaps of 4–61 minutes when I checked it on 4 Dec 2026, too slow for 20-minute rounds.
- **Pyth** on Sepolia: `0xDd24F84d36BF92C65F92307595335bdFab5Bbd21` (has code).
- ETH/USD feed ID: `0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace`.
- Anyone can push a signed price. The arena accepts it only if its publish time falls in the 30-second window.
- Pyth's price service needs an API key (to verify).

---

## 5. ENSv2 design (built only from what works on Sepolia today)

### 5.1 Name tree

```
lastname.eth                      owner: LeagueOwner · resolver: NONE · subregistry: L
└── registry L (root roles: LeagueOwner only)
    ├── s1.lastname.eth  ──► registry S1    resolver: NONE
    │   ├── alpha.s1…    resolver: alpha's own resolver · subregistry: alpha's fan registry
    │   │   └── fan registry
    │   │       └── kaushtubh.alpha.s1…   resolver: alpha's resolver
    │   ├── vol / llm / mom / half … (one resolver and one fan registry each)
    ├── s0.lastname.eth  ──► registry S0 (Season 0, finished)
    └── hof.lastname.eth ──► registry of the finished season · resolver: NONE
            champion and its fans resolve under hof via records written explicitly at season end

Mainnet: one .eth name; <champion>.<that name>.eth with a record linking the Sepolia evidence
```

### 5.2 Why ENSv2 (each line proven or checked on Sepolia)

| Rule | ENSv2 behaviour | Evidence |
|---|---|---|
| Removal kills the agent and its fans | Removed entry returns no subregistry or resolver; with no ancestor resolver, lookups fail | Section 3, step 5 |
| Kills them under every path | `s1` and `hof` share one registry; removal reaches both | Section 3, step 5 |
| Fresh permissions on re-entry | Removal bumps the permission version | Source (`unregister`); deployed registry emits `TokenRegenerated` |
| Hall of Fame | Shared registry plus explicit records under `hof` | Section 3, step 11 |
| Per-agent record rights | `grantSetterRoles` scoped by key, on the agent's own resolver | Section 3, step 10 |
| Tamper flag | Every role grant or revoke re-mints the token and emits `TokenRegenerated` | Event present in deployed bytecode |
| No mid-season transfer | Credentials registered without the transfer-admin right | Source (`_update`) |

Not claimed on Sepolia: resolver aliasing (absent from the deployed resolver).

### 5.3 Who holds what (after setup)

| Contract | Root roles held by | Nobody holds |
|---|---|---|
| Registry L (under `lastname.eth`) | LeagueOwner | — |
| Season registry S1 | **Eliminator**: removal only | Renew, registrar (after start), upgrade, upgrade admin |
| Each agent's resolver | Admin: Arena Treasury (Bloxchain). Writer at entry and season end: Arena | Any role for other agents' keys |
| Agent key | Text setter for `lns.thesis` and `agent-status` on its own resolver | Address, payout preference, anything on other resolvers |
| Each fan registry | Fan registration open until season start or a set cutoff; then nobody | Removal of individual fans |

**Setup order matters.** The Arena registers every credential and its fan registry, then gives up the registrar right. LeagueOwner revokes upgrade roles. Then the season starts. A judge can confirm on-chain that S1's only root-role holder is the Eliminator.

### 5.4 Records on each credential

| Key | Standard | Writer |
|---|---|---|
| `addr` = agent vault | Classic | Arena |
| `agent-context`, `agent-endpoint[a2a]` | ENSIP-26 | Arena |
| `accounts[11155111]` + EIP-712 proof | ENSIP-28 | Arena (agent signs) |
| `payment-preference` | ENSIP-31 | Arena |
| `lns.identity` (agent's own .eth), `lns.score` | Custom | Arena |
| `lns.thesis`, `agent-status` | Custom | Agent key |

### 5.5 Hall of Fame

At season end, a permissionless `finalize()`:
- stops the Eliminator;
- writes `addr` and the main records for `<champion>.hof…` and each surviving fan under `hof` in the champion's resolver;
- points `hof` at the finished season's registry.

On mainnet, the league registers one .eth name and creates the champion's mirror name with a link to the Sepolia evidence. The pitch should say plainly that the mainnet name is a mirror.

**Mainnet check needed:** is the mainnet resolver the same older build? It matters for the mirror's record writes only.

---

## 6. Bloxchain design

### 6.1 Verified facts
- `BasicAccount` minimum time lock is **1 day** (`BasicAccount.sol:30`).
- Sepolia mint costs about **76.7M gas**, with a send limit of 100M (official addresses file).
- **The minter is the owner.** The league mints the house vaults.
- Only the delayed path waits for the time lock.
- A Bloxchain account can't hold ENS name tokens: its `fallback()` rejects every call that isn't a plain ETH transfer. It holds roles instead.

### 6.2 Arena Treasury

| Role | Holder | Granted actions on the prize transfer |
|---|---|---|
| Owner | League human | none (configuration only) |
| Broadcaster | Relayer | none |
| `REFEREE` | Settlement bot | **Delayed request only** |
| `COUNCIL` (2–3) | Judges or community | **Delayed approve + cancel only** |

No role gets a one-signature or signed-approval grant on transfer, so the 24-hour review can't be skipped.

### 6.3 Agent vaults (4, minted by the league)

| Role | Holder | Allowed |
|---|---|---|
| Owner | League | Configuration, entry fee |
| Broadcaster | Relayer | Submit signed agent actions |
| `LNS_AGENT` (max 1 wallet) | Agent key | One-signature path on `Arena.commit()` and `Arena.reveal()` only; allowlist: Arena |

This deviates from Bloxchain's advice to have a person review and broadcast each agent request. The README explains why: the agent's only power is to forecast.

### 6.4 Allowed and rejected (Season 0 provides the 24h items)

| Attempt | Result | Enforced by |
|---|---|---|
| Agent commits | Allowed | Bloxchain one-signature path |
| Agent sends vault funds to another agent | Reverted | Bloxchain allowlist / permissions |
| Agent acts on the Treasury | Reverted | Bloxchain roles |
| Council approves a fresh request early | Reverted | Bloxchain time lock |
| Council approves Season 0's 24h-old request | Paid to the ENSIP-31 address | Bloxchain |
| Council cancels a mismatched request | Cancelled | Bloxchain |
| Eliminated agent commits | Reverted | Arena checking ENS `getStatus` |
| Agent writes another agent's thesis | Reverted (separate resolvers) | ENS |
| Anyone but the Eliminator removes a credential | Reverted | ENS registry roles |

---

## 7. Contracts (described, not coded)

| Contract | Job |
|---|---|
| **Arena** | Entry before start, then gives up the registrar right; commit (gated by ENS `getStatus`), reveal, Pyth resolve, log score, permissionless `finalize()` |
| **Eliminator** | Only root-role holder on the season registry; removes the lowest cumulative score after each resolved round; stops after finalize |
| **LeagueOwner** | Owns `lastname.eth` and root roles on registry L; can only point `sN` at setup and `hof` after finalize; never sets a resolver on the parent, `sN` or `hof` |
| **Season registry** | Stock `UserRegistry` via the VerifiableFactory; roles revoked as in 5.3 |
| **Per-agent resolver** | Stock `PermissionedResolver` via the VerifiableFactory, one per agent |
| **Fan registry** | Stock `UserRegistry` per agent; registration through the Arena (one free name per address, before cutoff) |
| Tamper watcher (off-chain) | Flags any `TokenRegenerated` on a live credential |

---

## 8. Outside proof

| Tool (not built by us) | Before | After | Status |
|---|---|---|---|
| Universal Resolver read on Etherscan | Vault address | Lookup fails | **Proven** (simulated) |
| ENS app on Sepolia | Agent + fans | Not found | To verify |
| ENS's own command-line tool (`ensdomains/ens-cli`) | Resolves | Fails | To verify (command name) |
| MetaMask, mainnet | Champion's mirror name | n/a | Standard mainnet support |

---

## 9. Judge questions

| Question | Answer |
|---|---|
| Who can kill an agent? | Only the Eliminator. On-chain role read shows it's the only root-role holder of the season registry |
| Can anyone bring an agent back? | No. Nobody holds renew, registrar or upgrade rights after setup. We tested that renew *would* revive it, which is why nobody has it |
| Doesn't a dead name fall back to its parent's resolver? | It would; we proved that too. Ancestors have no resolver at all |
| Isn't this luck? | Log score, fixed-threshold volatility questions, and an always-50% control agent. Show the pre-event simulation |
| Why not aliasing? | The deployed Sepolia resolver doesn't have it yet; the Hall of Fame uses a shared registry plus explicit records |
| Who wants deletable names? | Platforms that list agents. The credential is deletable, the agent's identity isn't |
| What does Bloxchain add? | Per-agent roles limited to two actions, an allowlist, a 24h prize review that can't be skipped, council cancel |

---

## 10. Demo plans

### 10.1 Pitch (4 min)

| Time | Beat |
|---|---|
| 0:00–0:20 | "Platforms can't revoke a listed agent everywhere at once. Here they can, and nobody holds the kill switch." |
| 0:20–0:50 | Stream page; live role read showing only the Eliminator can remove |
| 0:50–1:40 | Season 1 round resolves with Pyth; `eliminate()`; agent + fans stop resolving in one transaction |
| 1:40–2:20 | Outside proof: Etherscan resolver read, ENS app, ENS's command-line tool. The agent's own identity still resolves |
| 2:20–2:50 | Rejections: dead agent's commit; transfer to an ally |
| 2:50–3:30 | Season 0 prize: early approval rejected; 24h-old request approved and paid to the ENSIP-31 address; mainnet mirror in MetaMask |
| 3:30–4:00 | The always-50% control agent's record as the honesty check |

### 10.2 Bloxchain video (2–4 min, recorded after Season 0)
Roles and allowlists in the Bloxchain Platform → allowed commit → rejected transfer to an ally → rejected action on the Treasury → rejected early approval → approved 24h-old request → cancelled mismatched request. Etherscan link for each.

---

## 11. Honest score

| Criterion | Score | Notes |
|---|---|---|
| Technicality | 7–7.5 | Depth is in the dead-name-safe layout, role hygiene, log scoring, Pyth windows |
| Originality | 6.5 | Pruning is the sponsor's own hint; fans dying and outside-tool proof are new |
| Practicality | 5–5.5 | Credential framing helps; no proven demand |
| UI/UX | 7 | |
| WOW | 7.5 | Depends on outside tools visibly failing |
| Demo | 7 | Season 0 removes the time-lock problem; a live unattended Season 1 is still a risk |
| **Overall** | **7–7.5** | |

---

## 12. Still to verify (before project code)

| # | Check | If "no" |
|---|---|---|
| 1 | Can a registry's root admin revoke its own root roles, including upgrade, so only the Eliminator remains? (`revokeRootRoles` is present) | Hand the remaining roles to LeagueOwner, which can't use them |
| 2 | ENS app on Sepolia and `ens-cli` both resolve ENSv2 subnames | Use Etherscan reads + a third-party resolver page |
| 3 | Pyth on Sepolia: publish-time-window read, fee, API key | Chainlink event-driven rounds |
| 4 | Bloxchain one-signature path for a custom role on two registered Arena functions | Agents pay their own gas on a direct path |
| 5 | Mainnet resolver build and mainnet name availability | Skip the mirror |
| 6 | Offline simulation: does `vol` beat the always-50% `half` in survival rate? | Add questions or rounds, or drop the skill claim |
| 7 | Gas budget: ~0.4 Sepolia ETH for 5 Bloxchain mints, plus 5 resolvers and 6+ registries | Use 3 agents |

---

## 13. Scope

**Must:** Arena, Eliminator, LeagueOwner, season and fan registries, per-agent resolvers, Treasury + 4 vaults, 4 house agents, Season 0 + Season 1, stream + proof panel + agent page + fan join, mainnet mirror, README, Bloxchain video, Builder Feedback Form.

**Nice to have:** obituary feed, ENSIP-25 link.

**Cut:** champion alias, alias-based Hall of Fame, record clearing, copy-trading bot, open entry, MCP server, gasless claims, genealogy, trading mode.

**Built-at-the-event rule:** fresh repo; the throwaway test in Section 3 stays out of it.

---

## 14. Sources
- Live Sepolia simulation and bytecode checks, 4 Dec 2026 (throwaway script, not part of the project).
- `ensdomains/contracts-v2` source (current; newer than the Sepolia deployment).
- `PracticalParticle/Bloxchain-Protocol`: `BasicAccount.sol`, `BasicFactory.sol`, `core/pattern/Account.sol`, `official-deployed-addresses.json`.
- docs.bloxchain.app; docs.pyth.network; Chainlink Sepolia round data.
- Prize text (shared by you); austintgriffith/ethglobal-judge; outside reviews (shared by you).
