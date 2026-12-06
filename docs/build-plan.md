# LNS (Last Name Standing): build plan for one builder with 46 hours

**Tracks:** ENS ("Best Integration of AI Agents with ENSv2", $5k: 2k/1.5k/1k/500) and ParticleCS ("Best Governed Agentic App with Bloxchain", $1.75k: 1k/500/250)
**Deadline:** Sun 6 Dec, 12:00 EST = **22:30 IST**. We submit by 22:00 IST.
**Now:** Sat 5 Dec, 00:15 IST.
**Team:** solo. **Oracle:** Chainlink, with each price proven against the round before it. **Funds:** at least 1 Sepolia ETH, plus some mainnet ETH.

---

## Context

Spec v4 (`~/Desktop/LNS/Last Name Standing - Ideation Spec v4.md`) is a strong concept, but it was written without three things:
- the deadline, which is 46 hours away;
- the current ENSv2 deployment;
- Pyth's new paid-key requirement.

This plan does three jobs:
1. It corrects the spec against verified facts.
2. It sharpens the product so it scores higher on both tracks.
3. It splits the build into 12 steps you can run one at a time. Each step has a "done when" test and a fallback if it runs late.

Nothing gets built until you approve this.

---

## 1. What the research changed in spec v4

| # | The spec says | Verified fact (Dec 4) | What this plan does |
|---|---|---|---|
| 1 | "The Sepolia deployment is older than the source" | **Backwards.** The `main` branch is stale (July). The deployed code is on branch `deploy/mainnet-v2-20261002`. Official addresses come from docs.ens.domains/learn/deployments#sepolia-ensv2 | Build interfaces from the deploy branch and pin the docs addresses. **Re-prove Section 3 against these addresses**: the throwaway test may have used old ones |
| 2 | Resolver aliasing is missing | It was renamed: `linkToNode` / `linkToRecord`, gated by `ROLE_LINK` | Hall of Fame can use links (Tier B) if the step-2 fork test confirms them |
| 3 | Pyth, 30-second window | Hermes returns **401 without a paid key** (from about $500/month) and keeps only about 3 hours of history | **Chainlink, proven against the previous round** (see 4.3). No key. Nobody can choose the price, and anyone can settle a round later and get the same answer |
| 4 | "Any price in the window is accepted" | Even with a key, that lets whoever settles cherry-pick a price | The Chainlink design prevents cherry-picking by construction |
| 5 | Season 0 ends 24h before judging to provide the 24h-old request | Unworkable: Season 0 can't finish in time | **PrizePool decoupling.** The Treasury's 24h-delayed request funds a `PrizePool` contract *now*. The pool pays whichever champion wins later |
| 6 | Commit = `hash(p1…p4, salt)` | Another agent can copy that hash, then reveal the same forecasts once the original reveals | The hash binds chainId, arena, season, round, **vault**, the forecasts and the salt |
| 7 | ENSIP-28 and ENSIP-31 are text records | They are **data records** (ENSIP-24). ENSIP-28 has a fixed EIP-712 `Consent` shape. ENSIP-31 uses ERC-7930 encoding | Write them with `setData`, in the exact formats (Section 4.4) |
| 8 | ENS app / CLI "to verify" | sepolia.app.ens.domains and sepolia.explorer.ens.domains resolve ENSv2. `ensdomains/ens-cli` supports ENSv2. **The Explorer rejects registries built from older `UserRegistryImpl`** | Use UserRegistryImpl `0x0822d199…` (from the docs) and check it on-chain in step 2 |
| 9 | Mainnet name is only a "mirror" | **ENSv2 is live on mainnet.** The prize gives mainnet bonus points | Tier B #1: a real mainnet ENSv2 name with the champion's subname |
| 10 | `FEEDBACK.md` is Uniswap's rule | A copy of the ParticleCS prize page asks for a **root `FEEDBACK.md`** *and* the form (forms.gle/DKkTisEkeEeh7nay7) | Do both. It's cheap |
| 11 | Two videos | ETHGlobal allows **one** video of 2–4 min, at least 720p, **no AI voiceover, no speed-up** | One 4-minute video that covers both tracks' must-show items |
| 12 | (not covered) | ETHGlobal requires disclosure of AI tool use **plus the spec and prompt files** | Add `docs/` with spec v4, this plan and `AI_USAGE.md` |
| 13 | Bloxchain "to verify" | Confirmed in source: an agent EOA with `SIGN_META_REQUEST_AND_APPROVE` on the handler and target selectors signs; the broadcaster (`EXECUTE_META_…`) submits; the target selector must be registered and its targets allowlisted; nonces run in sequence. SDK 2.0.2 and contracts 2.0.0 shipped Dec 2, and the **docs still describe 1.x** | Read the source rather than the docs. Have the Platform UI as a fallback |
| 14 | Mint ≈ 76.7M gas | Confirmed (100M gas limit). BasicFactory is `0xd0b7fb73…` | Mint all 5 accounts in **Step 1** to learn the real cost early |

---

## 2. Product analysis

### 2.1 What the product is
**A revocable listing credential for agent platforms.** A platform issues a listed agent a name under its own namespace, and the name lives only while the agent performs. When it stops, a contract (not a person) removes the name. The agent, its fans' names, and every app that looks the name up lose it in one transaction. The agent's own identity (its own .eth) is untouched.

The league is the testing ground: 4 forecasting agents, eliminated by log score, with Chainlink settlement.

### 2.2 What a judge must believe after 4 minutes
1. **A contract killed it, not a person.** A live role read shows the Eliminator is the only root-role holder on the season registry. Nobody holds renew, registrar or upgrade rights.
2. **It died everywhere, in tools we didn't build:** ENS's own app, the ENS Explorer, a Universal Resolver read on Etherscan, and `ens-cli`. The agent's own identity still resolves.
3. **The judge's own name died with it.** Judges join as fans with no Sepolia ETH needed, under the agent they pick. That is the WOW, and spec v4 blocked it: registration closed at season start and cost gas.
4. **The agent could only ever forecast.** Its Bloxchain vault lets its key sign only `commit` and `reveal` on the Arena. Everything else is rejected on-chain.
5. **The money waited.** The prize went through a 24h review that the council could cancel, and it paid out to the champion's ENSIP-31 address.

### 2.3 Where points are won or lost (ETHGlobal criteria, equally weighted)

| Criterion | Spec | Lever in this plan |
|---|---|---|
| Technicality | 7–7.5 | Fork tests that re-prove the cascade on the current deployment; prices proven against the previous round; vault-bound commits |
| Originality | 6.5 | Pruning was the sponsor's own hint. Ours stands out through **fans dying with the agent**, proof in outside tools, and **the ENSv1 contrast**. In v1, a removed parent leaves its subnames resolving (zombies); in v2 the whole subtree dies (Tier B #2) |
| Practicality | 5–5.5 | Frame it as a credential **kit** for platforms (marketplaces, x402 directories, ERC-8004 registries), with the league as proof. The README gives a "drop-in for your platform" section. The fleet is read from ENS, nothing is hard-coded (a prize rule) |
| Usability | 7 | One page per question: Live / Proof / Agent. One-click fan join without gas. Copy-paste `cast` and `ens` commands so anyone can verify |
| WOW | 7.5 | The judge's own name dies, shown in ENS's app |

**Honest expectation:** finishing Tier A cleanly gives a realistic ENS placing (2nd–4th) and a good ParticleCS chance. About 10 public repos target that prize; all are generic treasuries or policies, and none is a governed fleet. An ETHGlobal finalist spot is unlikely for a solo 46-hour build, so we don't optimise for it.

### 2.4 Prize-text coverage
- **ENS suggestions:**
  - fleet as a subtree, pruned by a loop ✅ core
  - EAC delegation of record rights to agents ✅ core
  - ENSIP-26 endpoints ✅
  - ENSIP-28 consent ✅
  - ENSIP-31 payment ✅
  - ENSIP-25 agent registry: Tier B #3
  - names resolve ✅; mainnet: Tier B #1
  - no hard-coded values ✅
  - live demo link ✅
- **ParticleCS:**
  - official addresses and latest SDK ✅
  - at least 1 governed account ✅ (5 accounts)
  - "coordinated account fleets" ✅ and "review-before-settle" ✅
  - repo with setup, architecture and tx links ✅
  - allowed and rejected actions shown on-chain ✅
  - `FEEDBACK.md` + form ✅

---

## 3. Scope tiers

**Tier A: must ship, and is enough to submit to both tracks**
- Contracts:
  - Treasury + PrizePool with a 24h request;
  - ENSv2 tree: season registry, one resolver and one fan registry per agent;
  - Arena;
  - Eliminator;
  - Chainlink oracle;
  - role burns (who holds what after setup).
- Agents and runner:
  - 4 vaults with meta-transaction commit and reveal;
  - 4 agents: `vol`, `mom`, `half`, `llm`;
  - keeper and runner;
  - Season 0 (overnight) and Season 1 (live).
- Web app: Live / Proof / Agent pages, and fan join without gas.
- Submission: one video, README, `FEEDBACK.md` + form, AI disclosure.

**Tier B: only after Tier A is live, in order of return on time**
1. Mainnet ENSv2 name + champion subname with records linking to the Sepolia evidence (about 1h, bonus points)
2. ENSv1 zombie fork test + a panel on the Proof page (about 45 min)
3. ENSIP-25: register agents in ERC-8004 on Sepolia + `agent-registration[…][id]` (about 1h; Sepolia address still to verify)
4. Rolling seasons: the runner deploys Season N+1 after each finalize, so a judge always lands on a live round (about 1.5h, because the deploy script is built to take a season number from the start)
5. Luck simulation: survival rate of `vol` vs `half` over 1,000 simulated seasons of Binance hourly data, with a chart in the README (about 1.5h)
6. `hof` Hall of Fame via a shared registry plus explicit records, or `linkToNode` (about 1h)

**Tier C: cut unless the deadline moves.** Out:
- a `LeagueOwner` contract (role burns replace it unless step 2 proves they can't work);
- the Treasury holding resolver admin;
- evolutionary spawning (`lns.genome`);
- entry fees;
- an obituary feed;
- A2A agent cards beyond a static JSON.

---

## 4. Architecture

### 4.1 Pieces
```
contracts/ (Foundry)   PrizePool · Arena · Eliminator · ChainlinkRoundOracle (lib) · LogScore (lib)
                       interfaces/ens/* from contracts-v2 @ deploy/mainnet-v2-20261002
                       script/DeploySeason.s.sol(seasonN)   test/fork/*.t.sol (Sepolia fork)
runner/ (TS, viem, @bloxchain/sdk 2.0.2)
                       bloxchain/ mint + configure Treasury & vaults, create/cancel/approve requests
                       keeper     settle → eliminate → finalize → (Tier B) next season
                       agents/    half · mom · vol · llm  (signer per agent, salts persisted to disk BEFORE commit)
                       ens/       discover the fleet from the season registry + records (no hard-coded list)
web/ (Next.js on Vercel, viem + @ensdomains/ensjs ≥5.4)
                       /  live   /proof   /agent/[label]   /api/fan (relayer pays gas, rate-limited)
docs/                  spec-v4.md · build-plan.md · AI_USAGE.md        FEEDBACK.md · README.md (root)
```

### 4.2 Who holds what after setup (the judge reads this on /proof)

| Contract | Holds | Nobody holds |
|---|---|---|
| `lastname.eth` in ETHRegistry (name set by config; fallback `lnsleague.eth`) | Deployer, with set-subregistry / set-resolver revoked once the season is pointed | Ability to swap registry L |
| Registry L | Deployer: **registrar only** (needed to add `s2`, `hof`) | Set-subregistry/resolver on existing entries, upgrade |
| Season registry Sₙ | **Eliminator: `ROLE_UNREGISTER` only** | **Registrar and REGISTER_RESERVED, both of which can revive** (the Arena gives them up at start), renew, upgrade, upgrade admin |
| `lastname.eth`, `sₙ`, `hof` | **No resolver** (spec v4, step 9: an ancestor's resolver would bring dead names back) | — |
| Each agent's resolver | Arena: setter for `addr` + `lns.score`. Agent key: setter for `lns.thesis` + `agent-status` | Deployer (revoked after records are written); other agents' keys |
| Each fan registry | Arena: registrar (fans join while the agent is alive) | Unregister (nobody can remove a single fan) |
| Credential token | Arena (ERC1155 receiver), registered with **roleBitmap 0**, far-future expiry | Transfer |

**Why the Arena may keep registrar on fan registries** (unlike spec v4, which closed them at season start): registering into a dead agent's fan registry can't revive anything, because the agent's own entry is gone. The Arena also refuses joins when `getStatus(agent) != REGISTERED`. That keeps fan join open during the live season, which the judge moment needs.

### 4.3 Game rules (changes from spec v4 in bold)

1. **Round schedule.** `commitClose = t0 + 5m`, then `T_lock = commitClose`, then `T_res = T_lock + 30m` (configurable per season).
2. **Questions:**
   - Q1: ETH up?
   - Q2: BTC up?
   - Q3a/b: does ETH move more than X1 / X2 (fixed for the season, e.g. 0.25% and 0.75%)?
3. **Commit.** `commit(round, h)` must come from a registered vault whose credential has `getStatus == REGISTERED`. The hash is **h = keccak256(abi.encode(chainid, arena, season, round, vault, p[4], salt))**.
4. **Reveal.** Allowed in `[T_lock, T_res)`. A missing reveal counts as 1% on every actual outcome.
5. **Settle** is permissionless and **can be done later**: `settle(round, ethLockRid, btcLockRid, ethResRid, btcResRid)`. For each feed the oracle checks two things:
   - `updatedAt(rid) ≥ T` and `updatedAt(rid−1) < T` (same phase; a round at a phase boundary is rejected). That makes the round the unique first one at or after T.
   - If the resolve rid **equals** the lock rid (no update in between), it counts as **no move** and is scored normally, since that round is fixed forever. The plan originally made settlement wait here, which would deadlock (Step 3, decision 2).
   Once settled, scores are computed and the Arena writes `lns.score` to each live agent.
6. **Score.** `ln(p)` or `ln(1−p)` from a 99-entry table scaled by 1e6. A round takes about 40–60 min: on Sat 08:40 IST the last 12 Sepolia rounds were 1–31 min apart (about 12 min typical) for both ETH/USD `0x694AA176…` and BTC/USD `0x1b44F351…`, both confirmed on-chain.
7. **Eliminate.** `Eliminator.eliminate(round)` is permissionless. It removes the agent with the lowest cumulative score. Ties go to the lower round score, then `keccak(label)` order. It calls `S.unregister`.
8. **Finalize** when one agent is left. `PrizePool.claim(season)` pays the champion's payout address, the same one encoded in its ENSIP-31 record.
9. **Theses** are written by the agent key only after commit closes.

### 4.4 Records on each credential
| Key | Kind | Writer |
|---|---|---|
| `addr` = agent vault | address record | deployer at setup (via resolver `initialize` calls) |
| `agent-context`, `agent-endpoint[web]` (agent page), optional `agent-endpoint[a2a]` (static agent card) | ENSIP-26 text | deployer at setup |
| `accounts[11155111]` = agent key (packed 32-byte word); `accounts[11155111][<key>]` = `abi.encode(expiresAt, sig)` | ENSIP-28 **data**. EIP-712 domain `{name:"ENS Name Owned Accounts",version:"1",chainId}`, type `Consent{node,accountChainId,account,expiresAt}` | deployer writes; agent key signs |
| `payment-preference` = ERC-7930(Sepolia, payout address) | ENSIP-31 **data** | deployer |
| `lns.identity` = agent's own Sepolia .eth | text | deployer |
| `lns.score` | text | Arena, each round |
| `lns.thesis`, `agent-status` | text | agent key (via `grantSetterRoles`) |

---

## 5. Build sequence

Do the steps in order. Each one ends with a check before the next starts.

### Step 1: Treasury, PrizePool and the 24h request (critical path; hard deadline Sat 16:00 IST)

**Goal:** by about 11:00 IST Sat, two 24h-delayed Treasury requests exist on Sepolia, and the governed accounts are minted. Request (a) becomes approvable about 11:00 IST Sun, 11.5h before the deadline.

**Facts checked for this step (Sat 08:40 IST):**
- **Gas.** Sepolia gas is about 0.0005 gwei and the block gas limit is 200M. Five 76.7M-gas mints cost about 0.0002 ETH, so gas is no longer a risk.
- **Version.** Bloxchain source is pinned to tag `sdk-v2.0.2` (contracts 2.0.0). `R` below = github.com/PracticalParticle/Bloxchain-Protocol/blob/sdk-v2.0.2.
- **Minting.** `BasicFactory.cloneBlox(owner, broadcaster, recovery, timeLockSec)` emits `BloxCloned(original, clone, initialOwner)`. `msg.sender` must equal the owner. The time-lock must be between 1 and 90 days.
  - SDK: `new BasicFactory(pub, wallet, factory, chain, basicFactorySendGasLimit(resolveOfficialNetwork(official, 11155111)))`, then `.cloneBlox(...)`, then `.cloneAddressFromReceipt`.
- **Native transfer request.** `executeWithTimeLock(target, value, 0xd8cb519d /*NATIVE_TRANSFER_SELECTOR*/, "0x", gasLimit, keccak256("NATIVE_TRANSFER"))`. The txId comes from `txIdFromReceipt`. The release time comes from `getTransaction(txId, readAs)`, which only a role holder can read.
  - **Gotcha:** the SDK docstring says `0x00000000` for ETH. That is stale and reverts.
- **Approve and cancel.** `approveTimeLockExecution(txId)` reverts early with `BeforeReleaseTime`, and with `NoPermission` for anyone without the role. `cancelTimeLockExecution(txId)` works during the lock.
- **Role config.** The owner can't change roles with a normal transaction. It must sign a `roleConfigBatchRequestAndApprove` meta-transaction, and **the broadcaster submits it**. Reference pattern: `R/scripts/sanity-sdk/runtime-rbac/base-test.ts:369-460`.
- **No allowlist needed** for a native payout: `NATIVE_TRANSFER_SELECTOR` is pre-registered, and payees are not whitelisted (adding one reverts).
- **No role can send native ETH by default**, so the grants below are required.
- **Security rule.** Never grant `SIGN_META_APPROVE` or `SIGN_META_CANCEL` to anyone. The signed approve path skips the release time, so that grant would bypass the 24h review.

**Files** (fresh repo at `~/Desktop/LNS/lns`):
```
.gitignore  README.md (stub)  docs/spec-v4.md  docs/build-plan.md  .env (gitignored)  .env.example
deployments/sepolia.json            committed record: every address, txId, releaseTime, tx hash
contracts/  (forge init --no-git; delete Counter examples; solc 0.8.28)
  src/PrizePool.sol                 ~40 lines (below)
  src/interfaces/IChampionSource.sol  championPayout(uint256 season) → address  (the Arena implements it in Step 3)
  test/PrizePool.t.sol              unit tests
  script/DeployPrizePool.s.sol      deploy; verify on Sourcify (no API key needed)
runner/  (package.json type=module; tsx; viem; @bloxchain/sdk@2.0.2; @bloxchain/contracts@2.0.0; dotenv)
  src/env.ts                        load .env, one viem wallet client per role, Sepolia public client
  src/deployments.ts                read/merge/write deployments/sepolia.json (every script idempotent)
  scripts/01-keys.ts                create any missing role keys in .env (never overwrites), print addresses
  scripts/02-fund.ts                deployer → small gas amounts for broadcaster/referee/council; 0.06 ETH to the Treasury after minting
  scripts/03-mint.ts                cloneBlox ×5 (treasury, vault-vol, vault-mom, vault-half, vault-llm); skip any already recorded
  scripts/04-treasury-roles.ts      one signed RBAC batch (below); `flowReadiness()` check before sending
  scripts/05-request.ts             `create prize` | `create mismatch` | `approve <id>` | `cancel <id>`
  scripts/status.ts                 roles, pending requests and release times; simulated early approve and stranger request (should revert)
```

**Keys** (`.env`, each one generated once):
- `DEPLOYER` = owner of all 5 accounts, and deploys PrizePool. This is the only key you fund.
- `RECOVERY`
- `BROADCASTER`: relays every signed config batch. Later it also relays agent meta-transactions and fan joins.
- `REFEREE`
- `COUNCIL1`, `COUNCIL2`
- `AGENT_VOL`, `AGENT_MOM`, `AGENT_HALF`, `AGENT_LLM`: generated now, used in Step 6.
- `SEPOLIA_RPC_URL` defaults to publicnode; you can override it.

**`PrizePool.sol`:**
- `deployer` and `prize` (0.05 ETH) are immutable. `arena` is set once.
- `receive()` emits `Funded`.
- `bindArena(a)`: deployer only, once, non-zero address.
- `claim(season)`: requires an arena; season not already paid; `to = IChampionSource(arena).championPayout(season)` is non-zero. It marks the season paid, sends `min(balance, prize)` to `to`, and emits `Claimed`.
- Tests: funding; bind once; a stranger can't bind; claim before bind reverts; claim pays the champion; a double claim reverts; a zero champion reverts; a reverting payee reverts.

**Treasury role batch** (`04-treasury-roles.ts`), in order: CREATE, then ADD_WALLET, then ADD_FUNCTION. `roleHash = keccak256(name)`. Bitmap values: request = 1, approve = 2, cancel = 4.

| Role (max wallets) | Wallets | functionSelector | bitmap | handlerForSelectors |
|---|---|---|---|---|
| `REFEREE` (1) | REFEREE | `0xd8cb519d` native | 1 | `[0xd8cb519d]` |
| | | `EXECUTE_WITH_TIMELOCK_SELECTOR` | 1 | `[self]` |
| `COUNCIL` (2) | COUNCIL1, COUNCIL2 | `0xd8cb519d` native | 6 | `[0xd8cb519d]` |
| | | `APPROVE_TIMELOCK_EXECUTION_SELECTOR` | 2 | `[self]` |
| | | `CANCEL_TIMELOCK_EXECUTION_SELECTOR` | 4 | `[self]` |

- Signing: build with `roleConfigBatchExecutionParams`, sign as DEPLOYER via `MetaTransactionSigner.createSignedMetaTransactionForNew`, and submit as BROADCASTER via `RuntimeRBAC.roleConfigBatchRequestAndApprove`.

**Progress (Sat 09:16 IST):**
- ✅ Code is built. PrizePool passes 11/11 tests and the runner typechecks.
- ✅ The full flow passed on a Sepolia fork: mint ×5 (16.2M gas each), fund, role batch, prize and mismatch requests, status, cancel, a 24h jump, then approve. PrizePool received exactly 0.05 ETH.
- ✅ Keys are generated. DEPLOYER `0xe7A9…C850` holds **0.15 Sepolia ETH**, nonce 0; gas is about 0.0005 gwei.

**Live run on Sepolia**, from `~/Desktop/LNS/lns`, with the RPC from `.env` (publicnode). Stop at the first failure, and never re-run a step that already recorded its output.
1. Deploy PrizePool from `contracts/`, Sourcify-verified: `forge script script/DeployPrizePool.s.sol --rpc-url $SEPOLIA_RPC_URL --broadcast --private-key $DEPLOYER_PK --verify --verifier sourcify`. If Sourcify verification alone fails, continue and verify later; the deploy is what counts.
2. `npm run prizepool:record`: writes `deployments/sepolia.json`.
3. `npm run mint`: 5 accounts. It is idempotent and saves after each mint, so a re-run resumes.
4. `npm run fund`: gas for helpers, plus 0.06 ETH to the Treasury.
5. `npm run treasury:roles`: one signed batch, with the inner result checked.
6. `npm run request -- create prize`, then `npm run request -- create mismatch`.
7. `npm run status`. The expected output is in "Done when" below.
8. Report the Etherscan links and the release time of `prize`, about 09:25 IST Sun. Commit only if you ask. Then stop before Step 2.

**If something fails:**
- An RPC or nonce error: re-run the same script, since all of them are idempotent.
- `NoPermission` or a handler mismatch on the role batch: inspect with `status`, and do not retry blind.
- If the request can't be created by 12:00 IST, fall back to the Platform UI.

**Done when:**
- `deployments/sepolia.json` holds the PrizePool, the Treasury, 4 vaults, and both requests with `releaseTime ≈ request time + 86400`.
- `status` shows the REFEREE and COUNCIL wallets.
- A simulated `approve(prize)` as COUNCIL1 reverts `BeforeReleaseTime`.
- A simulated `executeWithTimeLock` as AGENT_VOL reverts `NoPermission`. That is a free preview of the video's rejected actions.
- You import the Treasury at bloxchain.app (Accounts → Import, Sepolia, address). It shows both roles and 2 "Blocked" pending requests.
- **Then pause for your review before Step 2.**

**Fallbacks:**
- If the signed RBAC batch still fails at 12:00 IST, configure the same roles in the Bloxchain Platform UI and keep the SDK for minting, requests and vaults.
- If the request isn't created by 16:00 IST, stop everything else until it is.

### Step 1 result: live Sat 09:45 IST
- Prize request txId 3 unlocks **Sun 03:56 UTC (09:26 IST)**.
- Addresses are in the README and `deployments/sepolia.json`.
- Sepolia gotchas are saved to memory:
  - forge underestimates gas about 5x on Sepolia;
  - publicnode caps call gas at 50M;
  - Bloxchain inner failures don't revert the outer transaction, so writes use explicit `BLOX_GAS`.
- **Commit first** (it's now ready):
  1. Turn the vendored `contracts/lib/forge-std` (1.3 MB, no git) into a submodule (`forge install foundry-rs/forge-std`). If that fails, commit it vendored.
  2. Refresh `docs/build-plan.md` from this plan.
  3. `git add -A`. `.env` is ignored and has been checked. The broadcast files, including the failed out-of-gas deploy, stay as an honest record.
  4. Commit "Step 1: PrizePool + Bloxchain Treasury, 4 vaults, 24h prize request (live on Sepolia)" with the Co-Authored-By line. Don't push: there's no remote yet.

### Step 2: ENSv2 fork tests on the current deployment (the evidence everything else rests on)

**Verified Sat 09:50 IST:**
- **Addresses.** All the docs addresses have code. `RootRegistry.getSubregistry("eth")` = ETHRegistry.
- **No ancestor resolver.** `RootRegistry.getResolver("eth")` = **0**, and the Universal Resolver reverts `ResolverNotFound` for a name that doesn't exist.
  - This matters because the Universal Resolver **falls back to the nearest ancestor's resolver if it supports extended resolution**, which PermissionedResolver does. So dead names fail outright only because no ancestor has a resolver.
- **Exact interfaces** (branch `deploy/mainnet-v2-20261002`). Anywhere a name is identified by `anyId`, its labelhash is accepted.
  - Registry:
    - `register(string label, address owner, IRegistry registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256 tokenId)`
    - `unregister(anyId)`, `renew(anyId, uint64)`
    - `getSubregistry(string)`, `getResolver(string)`: both return 0 once the name has expired
    - `getStatus(anyId)`, `getState(anyId)`, `getOwner(anyId)`
    - EAC: `grantRoles` / `revokeRoles(anyId, bitmap, acct)`, `grant` / `revokeRootRoles(bitmap, acct)`, `hasRoles`, `hasRootRoles`, `roles(anyId, acct)`
  - `UserRegistry.initialize(Grant[] {account, roleBitmap})`.
  - **The token ID is not the raw labelhash.** Its low 32 bits hold a version number. Use `getOwner(labelhash)` or `getTokenId`.
  - **`_mint` checks that the owner accepts ERC1155 tokens.** Contract owners need `onERC1155Received`.
  - **Granting or revoking roles on a name re-mints the token** (`TokenRegenerated`). Admin roles can only be set at registration.
  - Resolver:
    - `initialize(Grant[], bytes[] calls)`
    - **`setAddress(bytes name, uint256 coinType, bytes addr)`**, `setText(bytes name, string key, string value)`, `setData(bytes name, string key, bytes value)`. These take DNS-encoded names, not nodes.
    - `grantSetterRoles(bytes setter, address)`, with `setter = abi.encodeCall(setText, ("", key, ""))`. **It is scoped by key across every name in that resolver.**
    - `linkToNode(bytes sourceName, bytes32 targetNode)` needs root `ROLE_LINK`.
    - **No direct reads:** all reads go through `resolve(name, data)`.
  - `VerifiableFactory.deployProxy(impl, uint256 salt, bytes initData) returns (address)`.
  - `UniversalResolver.resolve(bytes name, bytes data) returns (bytes result, address resolver)`.
  - ETHRegistrar holds root `REGISTRAR|RENEW` (`0x10001`) on ETHRegistry, so a fork test can `vm.prank(ETHRegistrar)` → `ETHRegistry.register(...)`. The real registration in Step 5 uses commit (wait 60s), then register, paying MockUSDC `0x240b…14aa`. The registrar gives the owner `SET_SUBREGISTRY(+ADMIN) | SET_RESOLVER(+ADMIN) | CAN_TRANSFER_ADMIN`.
- **UserRegistry implementation.** Both `0x0822…` (in the docs) and `0x9bd8…` (on the branch) have code. Use the docs one, since the Explorer rejects older implementations.

**Files.** The interfaces are handwritten and minimal, with signatures copied verbatim. We avoid depending on all of contracts-v2 and its submodules.
```
contracts/src/ens/IENSv2.sol        IPermissionedRegistry (subset), IUserRegistry.initialize, Grant, Status, State,
                                    IPermissionedResolver (subset), IVerifiableFactory, IUniversalResolver, errors/events
contracts/src/ens/EnsRoles.sol      registry + resolver role bits (+ADMIN = <<128)
contracts/src/ens/EnsSepolia.sol    pinned addresses (docs list) — shared by tests and Step 5 scripts
contracts/src/ens/LibName.sol       dnsEncode(string), namehash(string), labelhash(string)
contracts/src/utils/ERC1155Sink.sol minimal onERC1155Received/BatchReceived (+ERC165) — reused by Arena later
contracts/test/fork/EnsLayout.t.sol the fork tests below; setUp forks "sepolia" at a pinned block (FORK_BLOCK env, else latest)
```

**Fixture** (`setUp`, mirrors the real layout):
1. Deploy registry L and season registry S (UserRegistry proxies through VerifiableFactory, with the test contract as root admin).
2. Register `lnsfork<block>.eth` with `vm.prank(ETHRegistrar)`: owner = test, subregistry = L, **no resolver**.
3. In L, register `s1` → S and `hof` → S. Both have no resolver and roleBitmap 0.
4. Agents `alpha` and `bravo` each get their own PermissionedResolver, whose `initialize` calls write `addr` (vault) and `lns.identity`, and their own fan registry. Register each in S with subregistry = fan registry and resolver = its own resolver.
5. Add `fan` under alpha (resolver = alpha's resolver, addr = fan EOA).

The helper `tryAddr(name)` calls `UR.resolve`, returning `(ok, addr)` and catching `ResolverNotFound`.

**Tests.** Each is named for the claim it proves.

| # | Test | Asserts |
|---|---|---|
| T1 | `test_Elimination_KillsAgentAndFans_UnderBothPaths` | Before: alpha and fan resolve under `s1`. After `S.unregister(alpha)`, `alpha.s1`, `fan.alpha.s1`, `alpha.hof` and `fan.alpha.hof` all revert `ResolverNotFound`. `bravo` is unaffected |
| T2 | `test_Renew_RevivesOnlyWithRootRenew` | A stranger's `renew` reverts. The root RENEW holder's `renew` brings alpha **and its fans** back, which is why nobody keeps RENEW |
| T3 | `test_AncestorResolver_ResurrectsDeadNames` | After elimination, give `s1` a resolver (alpha's): `alpha.s1` resolves again. This is why ancestors have none |
| T4 | `test_SetterRole_ScopedByKeyNotName` | On a shared resolver, a key granted `lns.thesis` can write alpha's **and bravo's** thesis, but not `agent-status` or `addr`. On separate resolvers, writing to bravo's resolver reverts |
| T5 | `test_SeasonRegistry_OnlyEliminatorRemains` | S starts with test=ALL and eliminator=UNREGISTER. Then test `revokeRootRoles(ALL)`. Afterwards test can't register, renew, grant or upgrade; a stranger's `unregister` reverts; the eliminator's `unregister` works; `roles(ROOT, test) == 0` |
| T6 | `test_ParentOwner_BurnsRepointRights` | The owner revokes `SET_SUBREGISTRY`/`SET_RESOLVER` (+admin) on the `.eth` name, after which `setSubregistry`/`setResolver` revert. On L, drop every root role except REGISTRAR: repointing `s1` reverts, and registering `s2` still works. **If the owner can't revoke its own admin roles, write `LeagueOwner` (Tier C → A)** |
| T7 | `test_LinkToNode_Works` | A root `ROLE_LINK` holder links `alpha.hof` → alpha's node, and `alpha.hof` resolves to the vault. This decides Tier B #6 |
| T8 | `test_RoleChange_EmitsTokenRegenerated` | `S.grantRoles(alpha, SET_RESOLVER, x)` emits `TokenRegenerated` and the token ID changes. This backs the tamper watcher |
| T9 | `test_Live_NoAncestorResolverOnEth` | `Root.getResolver("eth") == 0`, and a nonexistent `.eth` name reverts. It guards against ENS changing this |
| T10 | `test_FanJoin_IntoDeadAgent_StaysDead` | After alpha is eliminated, registering a new fan in alpha's fan registry succeeds but never resolves. This backs keeping fan registration open (4.2) |

**Run:** `forge test` for unit tests. For fork tests: `source ../.env && forge test --match-path 'test/fork/*' -vv`, which forks through `rpc_endpoints.sepolia`.
- These tests prove logic, not gas, because forge's EVM is about 5x cheaper than Sepolia.

**Done when:**
- All 10 tests pass, with PrizePool's 11 tests still passing.
- The README gets an "ENS evidence" table mapping each spec claim to a test name.
- Commit "Step 2: ENSv2 fork tests". Then pause for review.

**Stop and rethink if:**
- **T1 fails**: it is the core claim.
- **T5 or T6 fails**: add `LeagueOwner`, and adjust the role table in 4.2.
- **T7 fails**: Hall of Fame stays on explicit records only.

### Step 2 result: Sat 10:20 IST, 12/12 fork tests and 27/27 overall
- **T1 holds:** the agent and every fan die under both `s1` and `hof`, and other agents are untouched.
- **New finding:** on the current deployment, `renew` does **not** revive a name. It comes back RESERVED, with no owner, subregistry or resolver; spec v4's finding came from the older deployment. The revival path that remains is **re-registration with the old fan registry**, by `REGISTRAR` (when AVAILABLE) or `REGISTER_RESERVED` (when RESERVED). Section 4.2 now lists both as "nobody holds".
- **T6 holds:** the parent owner can burn its own repoint rights on the `.eth` name and on L. **`LeagueOwner` stays cut.**
- **T7 holds:** `linkToNode` works, so **Tier B #6 Hall of Fame = a link**, with no copied records.
- **T10 holds:** registering into a dead agent's fan registry never resolves, so open fan join is safe.
- **Fork tests pin 5 blocks behind the tip**, because publicnode is load-balanced and the newest block can be missing.

### Step 3: Arena game logic (unit tests, no external calls)

**Design decisions (Sat 10:30 IST):**
1. **One Arena contract for all seasons.** Two reasons:
   - The vaults allowlist the Arena's address in Step 6, and changing that costs a signed batch per vault.
   - `PrizePool.bindArena` works once.

   The Eliminator is also one contract for all seasons.
2. **Settlement can't deadlock.** If Chainlink publishes nothing between `T_lock` and `T_res`, the first round at or after either time is the same round, and it stays the same forever. So **the same round counts as "no move"** (Q1–Q4 all false) instead of being rejected. Section 4.3 rule 5 is corrected.
3. **Season registry grants, set once in `initialize`:**
   - Arena: `REGISTRAR | REGISTRAR_ADMIN`. It needs the admin role to revoke its own registrar right, and it revokes both in `startSeason`.
   - Eliminator: `UNREGISTER`.
   - The deployer never holds a role, and `UPGRADE` is never granted.
   - The Step 5 fork test confirms that the Arena can revoke these from itself.
4. **ENS is the gate, not the Arena's own list.** `commit` and `registerFan` check `S.getStatus(labelhash) == REGISTERED`. `confirmElimination` also checks that ENS really shows the agent removed before the Arena marks it dead.
5. **Rounds are back to back.** `startSeason` opens round 0, and each confirmed elimination opens the next round immediately, or finalizes when one agent is left. No keeper call is needed to open a round.

**Files:**
```
contracts/src/Arena.sol                      the game (below), is IChampionSource + ERC1155Sink (owns the credentials)
contracts/src/lib/LogScore.sol               ln(p/100)·1e6 for p=1..99, packed int32 bytes constant; score(p, happened)
contracts/src/interfaces/IRoundOracle.sol    priceAt(feed, t, roundId) -> int256   (Step 4 implements it for Chainlink)
contracts/test/Arena.t.sol                   unit + fuzz, with mocks:
contracts/test/mocks/{MockRegistry,MockResolver,MockOracle}.sol
```
Reused: `IENSv2.sol` (registry, resolver and `Status` types), `LibName.dnsEncode` (fan names), `ERC1155Sink`, and `IChampionSource` (PrizePool reads it).

**Arena API.** The selectors stay stable because the Step 6 vault registrations depend on them.

**Setup**, by the owner, while the season is in SETUP only:
- `createSeason(n, registry, seasonLabel, commitWindow, horizon, x1Bps, x2Bps)`
- `registerAgent(n, label, vault, agentKey, resolver, fanRegistry, payout)`: calls `S.register(label, arena, fanRegistry, resolver, 0, far)`.
- `startSeason(n)`: requires at least 2 agents, revokes the Arena's own registrar roles, and opens round 0.

**Play**, from vaults:
- `commit(uint256 season, uint256 round, bytes32 h)`: before `commitClose`, once per round.
- `reveal(uint256 season, uint256 round, uint8[4] p, bytes32 salt)`: in `[tLock, tRes)`. Each `p` is in 1..99, and `h == keccak256(abi.encode(chainid, arena, season, round, msg.sender, p, salt))`.

**Permissionless:**
- `settle(season, round, ethLockRid, btcLockRid, ethResRid, btcResRid)`, after `tRes`:
  1. read the 4 prices through `IRoundOracle`;
  2. compute the outcomes bitmask;
  3. score each live agent (sum of 4 `LogScore`s, or `4·ln(0.01)` if it didn't reveal);
  4. add to the cumulative score;
  5. write `lns.score` to each agent's resolver, best-effort with try/catch, so a resolver problem can never block settlement.
- `registerFan(season, agentLabel, fanLabel, owner)`:
  - only during SETUP or LIVE;
  - the agent must be REGISTERED in ENS;
  - `fanLabel` is `[a-z0-9-]`, 3–32 characters;
  - one per owner per season.

  It registers in the agent's fan registry with resolver = the agent's resolver, then writes the fan's `addr`. The fan name is built from config: `fan.agent.seasonLabel.parentName`, with nothing hard-coded.

**Eliminator only:** `confirmElimination(season, round)`:
- requires the round to be settled and not already eliminated;
- target = `loserOf`, and ENS must show it not REGISTERED;
- marks it dead, then either opens the next round or finalizes and sets the champion.

**Views:**
- `loserOf(season, round)`: lowest cumulative score, ties broken by lower round score, then lower labelhash;
- `championPayout(season)`;
- `season`, `agent`, `roundInfo`, `commitOf`, `revealOf`.

**Events:** SeasonCreated, AgentRegistered, SeasonStarted, RoundOpened (t0, commitClose, tLock, tRes), Committed, Revealed, Settled (prices, outcomes), Scored, Eliminated, SeasonFinished, FanJoined. The web app and keeper read only these and ENS.

**Tests** (offline; the mocks emulate ENS status and resolver writes):

| Area | Must prove |
|---|---|
| Happy path | 4 agents, 3 rounds, 3 eliminations, then a champion. `championPayout` → `PrizePool.claim` pays it |
| ENS gate | Mark an agent unregistered directly in the mock registry: its `commit` and new fan joins revert even though the Arena still lists it alive |
| Commit | Non-vault, after close, or twice: all revert |
| Reveal | Before `tLock` or after `tRes`: reverts. Wrong salt or p outside 1..99: reverts. **A copied hash** (B commits A's hash, then replays A's p and salt) reverts, and B takes the missing-reveal penalty |
| Scoring | Exact values from the table for known outcomes. Missing reveal = `4·ln(0.01)`. Fuzz: a score is always ≤ 0, and the commit/reveal round-trip works for any p and salt |
| Settle | Before `tRes` or twice: reverts. **Same lock and resolve round → zero move** (Q1–Q4 false) |
| Elimination | Ties resolved deterministically at both levels. Only the Eliminator can confirm, only after settling, only if ENS shows the agent unregistered, and only once. No eliminations after the season finishes |
| Fans | A valid join writes `addr`. Rejected: a dead agent, the same owner twice, bad label characters, a finished season |
| Setup | Owner only, SETUP only. `startSeason` needs at least 2 agents and revokes the Arena's registrar roles (the mock records the revoke) |
| LogScore | ln(0.5) = −693147, ln(0.01) = −4605170, ln(0.99) = −10050, strictly increasing over 1..99 |

**Done when:**
- `forge test` passes everything: the new Arena tests, the 11 PrizePool tests, the 4 LibName tests and the 12 fork tests.
- `forge build --sizes` shows Arena under 24 KB.
- Commit "Step 3: Arena game logic". Then pause for review.

**Estimate:** about 2–2.5h, so done by about 13:00 IST, which is on plan.

### Step 3 result: Sat ~11:40 IST, 47/47 tests (20 Arena, 11 PrizePool, 4 LibName, 12 fork)
- `Arena.sol` is 19.0 KB, with 5.5 KB to spare.
- `LogScore` is a packed 396-byte table.
- `IRoundOracle` is the interface Step 4 implements.
- **The Eliminator was pulled forward from Step 5.** It is about 30 lines, and the Arena deploys it in its constructor, so its address is fixed with no setter and no circular setup. Its one path is: ask the Arena for the loser, call `S.unregister`, then call `confirmElimination`.
- **Fork tests now skip cleanly without `SEPOLIA_RPC_URL`**, so a fresh clone can run `forge test` straight away.
- **For Step 5, three things need fork tests against the real ENS contracts:**
  1. The Arena, holding exactly `REGISTRAR | REGISTRAR_ADMIN`, can revoke both from itself.
  2. The Arena needs resolver setter roles for `setAddress` (coinType 60, to write fan addresses) and `setText("lns.score")`.
  3. The agent key needs setter roles for `lns.thesis` and `agent-status`.

### Step 4: Chainlink oracle, proven against the previous round

**Checked on-chain (Sat 11:45 IST):**
- ETH/USD `0x694AA176…` and BTC/USD `0x1b44F351…` both have decimals 8 and proxy version 4.
- Both are on **phase 1, unchanged since January 2023**: round ids are `(1 << 64) + aggregatorRound`, and the latest aggregator rounds are about 38.2k and 35.9k.
- History is readable back to 2023, so late settlement works.
- **Trap: `getRoundData(phase << 64 | 0)` returns all zeros instead of reverting.** A naive check that the previous round updated before T would pass against that zero. So the first round of a phase (aggregator round ≤ 1) is rejected explicitly. That case is effectively impossible during the event, because no phase change has happened since 2023.

**Files:**
```
contracts/src/interfaces/AggregatorV3Interface.sol   minimal (getRoundData, latestRoundData, decimals)
contracts/src/oracle/ChainlinkRoundOracle.sol        is IRoundOracle; stateless; deployed once in Step 5
contracts/src/oracle/ChainlinkSepolia.sol            ETH_USD, BTC_USD constants (shared by tests + scripts)
contracts/test/fork/ChainlinkOracle.t.sol            fork tests on real Sepolia rounds (skip without RPC, pin tip−5)
runner/src/chainlink.ts                              findRoundAt(feed, t): exponential step back, then binary search
runner/scripts/oracle-find.ts                        `npm run oracle:find -- <unixTime|-3600>` prints ETH/BTC rids + proofs
```

**`priceAt(feed, t, roundId)`** checks, in order:
1. aggregator round > 1, else `PhaseBoundary`;
2. `updatedAt(roundId) != 0`, else `RoundNotFound`;
3. `updatedAt(roundId) ≥ t`, else `RoundBeforeTime`;
4. `updatedAt(roundId − 1) != 0`, which is in the same phase by construction, and `< t`, else `NotFirstRoundAtOrAfter`;
5. `answer > 0`, else `BadAnswer`.

If all pass, it returns `answer`. There is deliberately **no maximum delay**: a late first round is still the unique answer, and a cap could deadlock a round, as in Step 3 decision 2.

**Fork tests:**

| Test | Asserts |
|---|---|
| `test_AcceptsUniqueFirstRound` | With `t = updatedAt(k−1) + 1`, rid `k` is accepted and returns `answer(k)` |
| `test_AcceptsWhenUpdatedExactlyAtT` | `t = updatedAt(k)` → `k` is accepted (≥) |
| `test_RejectsLaterRound` | `k+1` → `NotFirstRoundAtOrAfter` |
| `test_RejectsEarlierRound` | `k−1` → `RoundBeforeTime` |
| `test_RejectsPhaseBoundary` | aggregator rounds 0 and 1 → `PhaseBoundary` |
| `test_RejectsUnknownRound` | latest+1000 → `RoundNotFound` |
| `testFuzz_ExactlyOneRoundAccepted` | For any `t` in the last 12 rounds' window, exactly one rid in `[L−12, L]` is accepted (32 runs) |
| `test_BothFeeds` | The same holds on BTC/USD |

**TS finder** (used by the keeper in Step 7):
- The script finds the rid for both feeds at `now − 1h`, re-reads it and the round before it, and prints the proof: `prev.updatedAt < t ≤ rid.updatedAt`.
- If the latest round is still before `t`, it returns "not yet published".

**Done when:**
- The fork tests pass, and all earlier tests still pass.
- `oracle:find` prints valid proofs for both feeds.
- Commit "Step 4: Chainlink round-proof oracle". Then pause.

**Estimate:** about 45–60 min, so done by about 12:45 IST.

### Step 4 result: Sat ~11:30 IST, 55/55 tests (8 new oracle fork tests including 32 fuzz runs)
- **The finder agrees with the contract:** `oracle:find` returns the same rid that the compiled `ChainlinkRoundOracle` accepts, checked by a deployless `eth_call`, for both feeds at t = now−1h and now−10min.
- **The fork tests share `test/fork/ForkBase.sol`:** it skips without an RPC and pins 5 blocks behind the tip.
- **The ETH/USD cadence has slowed to about 45 min** (rounds at …4628 → …7328 → …0088), against 1–31 min this morning. A round can take up to about 90 min before it can be settled. **Step 7 decision:** set the horizon to about 20 min, size Season 0 at about 3–4.5h, and have the keeper settle the moment both resolve rounds exist.

### Step 5: lastname.eth, Arena and the Season 0 tree on Sepolia

The Eliminator was already built in Step 3.

**Checked on-chain (Sat 11:40 IST):**
- `lastname.eth`, `volbot.eth`, `mombot.eth`, `halfbot.eth` and `llmbot.eth` are all **AVAILABLE**.
- Price via ETHRegistrar `0xf633…`, paid in MockUSDC `0x240b…` (6 decimals): `lastname` for 1 year = **8.00 USDC**; each `*bot` for 28 days (the minimum) = **0.61 USDC**.
- **MockUSDC has a public `mint(address,uint256)`** (simulation succeeded).
- Commit, then wait at least **60 s**, then register. That wait is why name registration lives in the TS runner, not a forge script.

**Split, with one source of truth for the grants:**
- **Solidity fork integration test.** Real ENSv2 contracts and the real Arena, with only the oracle mocked. It proves the three role assumptions left open from Step 3 and runs a full elimination on real ENS.
- **TS runner scripts** (viem and the forge artifacts) do the live deploy.
  - The node estimates gas (Step 1 gotcha). The scripts are idempotent and record everything in `deployments/sepolia.json`.
  - They are rehearsed on an anvil fork first. `FAST_FORWARD=1` uses `evm_increaseTime` instead of waiting 60 s.
  - `roles.ts` then audits the live deployment against the same rules the fork test asserts.

**Grants, per contract** (no `UPGRADE` anywhere, ever):

| Contract | Grants at `initialize` | After setup |
|---|---|---|
| L (under `lastname.eth`) | deployer: `REGISTRAR` only | same (adds `s1`, `hof` later) |
| `lastname.eth` (ETHRegistry) | registrar gives the owner SET_SUBREGISTRY/RESOLVER (+ADMIN) and CAN_TRANSFER_ADMIN | the owner **revokes SET_SUBREGISTRY/RESOLVER (+ADMIN)** (shown possible by T6). Subregistry = L, resolver = **none** |
| S₀ | Arena: `REGISTRAR | REGISTRAR_ADMIN`; Eliminator: `UNREGISTER` | `startSeason` (Step 7) removes the Arena's roles, leaving only the Eliminator |
| fan registry ×4 | Arena: `REGISTRAR` | same |
| agent resolver ×4 | deployer: ALL (temporarily), with `initialize` calls writing the records below | one `multicall` from the deployer, detailed below |

The resolver `multicall` does the following:
1. `grantSetterRoles`:
   - `setAddress(·,60,·)` → Arena (fan addresses);
   - `setText(·,"lns.score",·)` → Arena;
   - `setText(·,"lns.thesis",·)` and `setText(·,"agent-status",·)` → agent key;
   - `setText(·,"agent-endpoint[web]",·)` and `setText(·,"agent-context",·)` → deployer. These are **descriptive keys only**, so the web URL can be set in Step 8. This is disclosed on /proof.
2. `revokeRootRoles(ALL, deployer)`.

If the fork test shows `multicall` doesn't keep `msg.sender`, send the same calls as separate transactions.

**Records on each agent credential** (written in the resolver's `initialize`):
- `addr` (60) = vault.
- `addr` (coinType `0x80000000 | 11155111`, ENSIP-11 Sepolia) = vault. The prize is paid to the governed vault.
- ENSIP-26 `agent-context` = a strategy description.
- ENSIP-28 data `accounts[11155111]` = `abi.encode(agentKey)`, and `accounts[11155111][<key lowercase>]` = `abi.encode(expiresAt, sig)`:
  - `sig` is the agent key's EIP-712 signature over `Consent{node, accountChainId, account, expiresAt}`;
  - the domain is `{name:"ENS Name Owned Accounts", version:"1", chainId}`.
- ENSIP-31 data `payment-preference` = `0x0001 0000 03 aa36a7 00`, which is native ETH on Sepolia in ERC-7930.
- `lns.identity` = `<label>bot.eth`.

**Agent identity names.** `volbot.eth` and the other three have owner = agent key and their own PermissionedResolver (grants: agent key ALL), with `addr` = agent key. Each name stays alive after its agent is eliminated.

**Files:**
```
contracts/test/fork/SeasonSetup.t.sol   real ENS + real Arena + MockOracle:
    grants exactly as the table → registerAgent ×4 → registerFan → agent key writes lns.thesis (ok) / lns.score (refused)
    → startSeason (Arena self-revokes on REAL EAC) → settle → lns.score written by Arena → Eliminator → agent + fan dead (UR)
    → S₀ roles: Eliminator UNREGISTER only; Arena 0; deployer 0
runner/src/ens.ts                       dnsEncode, namehash re-export, ERC-7930 + ENSIP-28 consent signing, ABIs (from forge out/)
runner/src/artifacts.ts                 load abi+bytecode from contracts/out
runner/scripts/10-league.ts             deploy ChainlinkRoundOracle, Arena("lastname.eth", oracle, feeds), registry L; PrizePool.bindArena
runner/scripts/11-names.ts              mint 20 MockUSDC, approve; identity resolvers ×4; commit ×5 → wait 61 s → register ×5;
                                        lastname.eth: subregistry L, no resolver; then burn repoint roles
runner/scripts/12-season.ts <n>         S_n, fan registries, resolvers (records + setter grants + deployer root revoke);
                                        L.register("s<n>") → S_n; arena.createSeason(n, S_n, "s<n>", 300, 1200, 15, 40); registerAgent ×4
                                        (season stays in SETUP; Step 7 starts it once agents run)
runner/scripts/roles.ts                 read-only audit of every row above + UR resolution of agent, identity and ancestor names
```

**Season 0 parameters:**
- Commit window **5 min**; horizon **20 min** (Chainlink now updates about every 45 min, see Step 4).
- Q3 thresholds **X1 = 0.15%**, **X2 = 0.40%**: rough 20-minute ETH moves, so neither question is a foregone conclusion.
- Step 7 note: agents should read the **same Sepolia Chainlink feed's history**, not Binance, because the Sepolia prices (ETH $1411) may not track mainnet.

**Run order:**
1. `forge test` (the new SeasonSetup fork test, plus all 55 existing tests).
2. Anvil fork rehearsal: 10 → 11 → 12 0 → roles, everything PASS, then delete the scratch record.
3. Live on Sepolia: 10 → 11 → 12 0 → roles.

**Done when:**
- All tests pass, and the live `roles` audit is all PASS. Before the start, the Arena showing `REGISTRAR` on S₀ is marked "expected until startSeason".
- `vol.s0.lastname.eth` resolves to its vault in sepolia.app.ens.domains, the Explorer and an Etherscan UR read.
- `volbot.eth` resolves to the agent key.
- `lastname.eth` and `s0` have no resolver.
- Commit "Step 5: lastname.eth + Arena + Season 0 tree (live)". Then pause.

**Cut if late:** the identity names first. That means dropping 4 resolvers, 4 registrations and `lns.identity`.

### Step 5 result: Sat ~13:15 IST, live, role audit 29/29 PASS, 58/58 tests
- **The fork integration test passed first time.** On real EAC it proves three things:
  - the Arena gives up its own registrar roles;
  - the Arena writes fan `addr` and `lns.score`;
  - an agent key writes only `lns.thesis` and `agent-status`, nothing else.

  Also proven: `multicall` keeps `msg.sender`, and the ENSIP-28 consent verifies through the Universal Resolver.
- **The anvil rehearsal reached ALL PASS, and re-running sent no transactions** (nonce unchanged).
- **Live addresses** (also in the README and `deployments/sepolia.json`):

  | Contract | Address |
  |---|---|
  | Arena | `0xd3e9…aadf` |
  | Eliminator | `0x3d4E…8495` |
  | Oracle | `0x2894…a5cd` |
  | L | `0xf4BE…57b3` |
  | S₀ | `0x6877…7Dbc8` |

- **Registered:** `lastname.eth` (1 year) and `volbot`, `mombot`, `halfbot` and `llmbot.eth` (28 days).
- **The PrizePool is bound to the Arena.** That moved forward from Step 6.
- **Season 0 is in SETUP.** Step 7 starts it once the agents are running.
- **Still to do by hand:** open `sepolia.app.ens.domains/vol.s0.lastname.eth` and the Explorer in a browser to confirm the outside-tool view. I can't render those apps from the CLI.
- **Deployer has 0.0708 ETH left.** Gas is negligible.

**Estimate:** about 2.5–3h, so done by about 14:45 IST. CP2 is 20:00.

### Step 6: Governed agent vaults (Bloxchain policy: commit and reveal on the Arena, nothing else)

**Goal.** Each agent's key can make its vault do exactly two things: `commit` and `reveal` on the Arena, relayed by the broadcaster. Everything else is refused on-chain, with Etherscan links that prove it.

**Checked in source** (`@bloxchain/contracts` 2.0.0 `GuardController.sol`, `EngineBlox.sol`, `RuntimeRBAC.sol`, `BasicAccount.sol`), and read live on Sat 15:35 IST:
- **The vaults are bare:** 3 system roles, 30 built-in functions, broadcaster = BROADCASTER, balance 0. Gas costs about 0.00057 gwei, so it doesn't matter.
- **Path.** The broadcaster calls `vault.requestAndApproveExecution(metaTx)`. EngineBlox then runs these checks, in order:
  1. **Relay right:** the caller (the broadcaster) needs `EXECUTE_META_REQUEST_AND_APPROVE` on both the execution selector and the handler.
  2. **Signature:** the signer (the agent key) needs `SIGN_META_REQUEST_AND_APPROVE` on both; its nonce must be next in sequence (per signer); the signature is EIP-712.
  3. **Allowlist:** the (selector, target) pair must be on it.
  4. **Call:** the vault calls the Arena, so `msg.sender` = the vault, which is exactly what the Arena's vault-bound commit needs.
- **The handler doesn't restrict functions.** The `requestAndApproveExecution` schema has `enforceHandlerRelations = false`, so it can run any *registered* function. Without that, a custom function couldn't run through it.
- **Registering a function.** `REGISTER_FUNCTION`, run through the guard config batch, creates a non-protected schema with handlers = [itself]. The owner signs; the broadcaster submits `guardConfigBatchRequestAndApprove`. This is the same shape as Step 1's role batch.
- **The broadcaster's built-in role can take the new rights.** `ADD_FUNCTION_TO_ROLE` on the protected `BROADCASTER_ROLE` is allowed; only adding or removing its *wallets* is blocked. So no separate relay role is needed.
- **Inner Arena reverts don't revert the outer transaction:** the record just goes FAILED. The relay helper must check and decode the inner result.
- **The vault can't send money through the Arena:** the Arena has no payable function and no `receive`. A signed call that adds `value` fails inside, and no ETH moves. That matters later, because the champion's vault receives the prize.
- **A note for the README, to be honest about it:** the owner (DEPLOYER) stays root on every account. Each change it makes is an on-chain event, and `npm run vaults` audits the result.

**Policy for each vault** (4 vaults, 2 signed batches each, so 8 transactions). It is defined once in `src/vault.ts` and used by both the config script and the audit.

| Batch | Actions |
|---|---|
| Guard (owner signs, broadcaster submits) | `REGISTER_FUNCTION commit(uint256,uint256,bytes32)` and `reveal(uint256,uint256,uint8[4],bytes32)`. Operation `LNS_PLAY`; supported actions: SIGN + EXECUTE_META_REQUEST_AND_APPROVE only. Then `ADD_TARGET_TO_WHITELIST` (commit, Arena) and (reveal, Arena) |
| RBAC (same) | `CREATE_ROLE LNS_AGENT` (max 1 wallet). `ADD_WALLET` the agent key. `ADD_FUNCTION_TO_ROLE LNS_AGENT`: SIGN_META_REQUEST_AND_APPROVE on `requestAndApproveExecution`, `commit` and `reveal`. `ADD_FUNCTION_TO_ROLE BROADCASTER_ROLE`: EXECUTE_META_REQUEST_AND_APPROVE on `commit` and `reveal` |

- Never `SIGN_META_APPROVE` or `CANCEL`, and no native-transfer right for anyone.
- The signatures are checked against the forge artifact's `methodIdentifiers` (`e2543d7c` and `c6bd0ba5`), so a typo can't register the wrong selector.
- `handlerForSelectors` is read from the on-chain schema with `resolveHandlerForSelectors`, as in Step 1.

**Files** (no contract changes):
```
runner/src/vault.ts               policy (above); signArenaCall(agent, vault, fn, args, {target?, value?}) via createMetaTxParams
                                  (deadline 300 s, readAs = agent key) + MetaTransactionSigner; relay(metaTx) as BROADCASTER with
                                  BLOX_GAS, returns {hash, ok, innerError} decoded with the Arena ABI. Step 7's agents call only this.
runner/src/tx.ts                  + sendRejected(wallet, to, data, expectedError): simulate → require that exact error →
                                  send with explicit gas (no estimate) → require receipt status "reverted" → {hash, error, args}
runner/scripts/13-vaults.ts       per vault: guard batch if commit/reveal not registered or Arena not allowlisted; RBAC batch if
                                  LNS_AGENT missing. Idempotent, records every tx; `waitForTransactionAndAssertInner` on each
runner/scripts/vaults.ts          read-only audit (exit 1 on FAIL) + the six rejections below simulated (no tx)
runner/scripts/14-vault-evidence.ts  sends the six rejections as real reverted txs; skips any already recorded
runner/scripts/vault-smoke.ts     FORK ONLY. Refuses unless the RPC is 127.0.0.1/localhost AND answers `anvil_nodeInfo`.
                                  startSeason(0) on the fork → 4 agents commit through their vaults (Arena `Committed` from each
                                  vault) → warp → reveal (`Revealed`) → replay of a used signature rejected (nonce) → a commit
                                  signed with value>0 from a funded vault fails inside, vault balance unchanged
runner/scripts/02-fund.ts         + AGENT_VOL 0.001 ETH (it sends two rejected txs itself); BROADCASTER target 0.01 → 0.02 (Step 7 relays)
runner/src/deployments.ts         + vaults{key: {agentKey, guardTx, rbacTx}}, evidence{label: {from, to, error, args, tx}}
runner/package.json               vaults:config, vaults, vaults:evidence, vaults:smoke
README.md                         "Governed agents (Bloxchain)": per-vault policy table, rejected-actions table with links
```

**The six rejections**, sent live as real reverted transactions, each with its decoded error recorded:

| Label | Attempt | Expected error |
|---|---|---|
| `withdraw` | The agent key calls its vault's `executeWithTimeLock` (native, to itself) | `NoPermission(agent)` |
| `treasury` | The agent key calls the Treasury's `executeWithTimeLock` (native, to itself) | `NoPermission(agent)` |
| `off-allowlist` | Agent-signed `commit` aimed at the PrizePool instead of the Arena | `TargetNotWhitelisted(prizePool, commit)` |
| `other-function` | Agent-signed Arena `registerFan` through the vault | `ResourceNotFound(registerFan)`, because it isn't registered |
| `cross-agent` | `mom`'s key signs a `commit` for `vol`'s vault | `SignerNotAuthorized(mom)` |
| `escalate` | `vol`'s key signs a role batch granting itself native-transfer rights | `SignerNotAuthorized(vol)` |

**The allowed action, live.** An allowed commit only succeeds once a round is open, and opening Season 0 without agents running would give everyone a missed round, then eliminate whoever has the lowest labelhash. So:
- the allowed path is **proven now on a Sepolia fork** against the live vault config (`vault-smoke`);
- the **live link is the first commit of Season 0 (Step 7)**, recorded in the same table.

**Run order:**
1. Anvil fork rehearsal (tip−5, scratch `DEPLOYMENTS_FILE`), with everything PASS:
   1. fund;
   2. `vaults:config`;
   3. `vaults` (audit);
   4. `vaults:evidence`;
   5. `vaults:smoke`;
   6. `vaults:config` again, which must send 0 transactions.
2. Live on Sepolia: fund → `vaults:config` → `vaults` → `vaults:evidence` → `vaults`.
3. `npm run typecheck`; `forge test` (still 58/58).
4. README; refresh `docs/build-plan.md`; scan for `.env` and `_PK=0x…`.
5. Commit "Step 6: governed agent vaults (commit/reveal on the Arena only)". Then pause.

**Done when:**
- The live `vaults` audit is ALL PASS for all 4 vaults:
  - `commit`/`reveal` registered with exactly those 2 actions;
  - allowlist = [Arena] for each;
  - `LNS_AGENT` = [the agent key] with exactly 3 grants;
  - the agent key holds no other role;
  - the broadcaster holds EXECUTE only;
  - no role anywhere has SIGN_META_APPROVE/CANCEL or a native grant;
  - all 6 simulated rejections match.
- 6 reverted transactions are live, with links and decoded errors in the README.
- The fork smoke test shows 4 commits and 4 reveals landing in the Arena from the vault addresses.

**If it fails:**
- `CannotModifyProtected` or a similar error on `BROADCASTER_ROLE`: create `LNS_RELAY` (max 1 wallet) holding the broadcaster instead.
- The SDK signer refuses to sign for an unauthorised signer (in `cross-agent` or `escalate`): build the digest with the vault's `generateUnsignedMetaTransactionForNew` view and sign it directly.
- The whole meta-transaction path dead by Sat 23:00 IST: agents call from their own EOAs, as in the original fallback.

**Estimate:** about 2–2.5h, so done by about 18:00 IST, ahead of the 23:00 slot.

### Step 6 result: Sat ~16:45 IST, live, vault audit 50/50 PASS, 58/58 tests
- **All 4 vaults carry the policy:** 8 owner-signed batches, all recorded in `deployments/sepolia.json`. Relay rights went straight onto the protected `BROADCASTER_ROLE`, so the `LNS_RELAY` fallback wasn't needed.
- **The six refusals are live.** Each one:
  - was simulated first and had to fail with exactly the expected error;
  - is confirmed independently with `cast`: status 0, gas used 35k–144k of 3M, so none ran out of gas.
- **Fork rehearsal, run twice from scratch, all PASS:**
  - 4 commits and 4 reveals relayed through the vaults and recorded by the Arena;
  - a replayed signature refused with `InvalidNonce`;
  - a commit carrying 0.005 ETH failed inside, and the vault kept its ETH.
- **Bugs found and fixed:**
  - The relay helper judged success by whether a decoded error was present. A revert with no data (ETH sent to a non-payable function) is FAILED with nothing to decode, so it now uses the record's status.
  - **publicnode stale reads also hit Bloxchain**, in two ways:
    - a schema read right after the guard batch;
    - the signer's nonce, in `createMetaTxParams`.

    Reads are now retried, and signing re-runs when the SDK's pre-send simulation says `InvalidNonce`. Nothing is sent in between, so a retry can't double-submit.
- **Rehearsal only:** the anvil fork's priority fee is 1 gwei, about 1,800× Sepolia, so the fork accounts were topped up with `anvil_setBalance`.
- **For Step 7:**
  - the agents call `signAndRelay(agent, vault, arena, "commit" | "reveal", args)`;
  - the first live commit fills the README's "allowed" row.

### Step 7: Runner (keeper + 4 agents) and Season 0 (re-planned Sun 10:15 IST)

**Where we are.** It is Sun 10:10 IST, with about 12h to the deadline, so CP3 was missed by about 8h. The CP3 cut rule applies: Season 0 runs at midday while Step 8 is built.
- Season 0 is in SETUP; the 4 vaults are governed (Step 6).
- The PrizePool is empty, and the prize request (txId 3) has been approvable since 09:26 IST.
- Balances: deployer 0.0597, broadcaster 0.0200, AGENT_VOL 0.001, the other agent keys 0.
- **Your decisions:**
  - no Claude at runtime, so `llm` becomes a rule-based contrarian;
  - approve the prize now and create the `fresh` request.

**Measured just now, and it shapes the agents.** Sepolia ETH/USD and BTC/USD update in two ways:
- on a **~1% deviation**: the last 24 such updates moved 100–150 bp;
- on a **~60-min heartbeat**: those moved 2–85 bp.

Gaps between updates ran 1–61 min. Two consequences:
- **Many windows settle "no move".** The lock and resolve prices are the first rounds at or after `tLock` and `tRes`. With a 20-min horizon, roughly half the windows contain no update, and then all four questions settle false.
- **Whether an update lands is largely predictable.** It depends on how old the latest round is: a round already 45 min old is due a heartbeat within about 15 min.

So the skill here is modelling **the oracle**, not the market. That's the agents' edge, and their theses say so.

**Files** (no contract changes):
```
runner/src/market.ts      feed history (48 h, viem multicall, incremental), firstAtOrAfter, outcomesFor (mirrors
                          Arena.outcomesFor), backtest(lockLead, resLead, x1, x2, ageNow) → conditional base rates
runner/src/agents.ts      strategies by label: half · mom · vol · llm(contrarian) → { p: [4], thesis (≤ 280 chars) }
runner/src/fleet.ts       discover: Arena.seasonInfo/agentInfo → ENS getStatus (season registry) + ENSIP-28
                          accounts[11155111] read through the Universal Resolver must equal the Arena's key → match a
                          local key by address. No HOUSE_AGENTS import: an agent we hold no key for is skipped.
runner/src/state.ts       one file per play: state/<arena>/s<n>/r<r>/<label>.json {p, salt, h, thesis, llm io, txs};
                          write tmp → fsync → rename BEFORE the commit is signed (STATE_DIR overridable)
runner/src/keeper.ts      settle (findRoundAt ×4) · Eliminator.eliminate · PrizePool.claim (only if pool ≥ prize)
runner/scripts/runner.ts  loop every 10 s on chain time (never Date.now); flags --once, --dry, --selftest
runner/scripts/15-start.ts  preflight (fleet ok, vault audit, balances, Chainlink fresh) → startSeason(n) as DEPLOYER
runner/scripts/fan.ts     registerFan via BROADCASTER (permissionless), then a UR check that the fan name resolves
runner/scripts/02-fund.ts + AGENT_MOM/HALF/LLM 0.0005 ETH (thesis writes from the agent keys)
runner/src/deployments.ts + seasons[n].run: startTx, rounds{r: commits, reveals, theses, settleTx, outcomes,
                          eliminateTx, eliminated}, finished, claimTx (reload-modify-save; only the runner writes it)
runner/package.json       runner, runner:bg / runner:stop (nohup caffeinate + restart loop → state/runner.log),
                          season:start, fan (no new dependencies)
runner/src/league.ts      llm's agent-context → the contrarian description (for later seasons)
```
**No Claude at runtime (your decision).** The `llm` label is already registered in Season 0, so it stays. Its strategy becomes rule-based, and the records say so honestly:
- the deployer still holds the `agent-context` setter on each resolver (granted in Step 5);
- one `setText` rewrites `llm.s0`'s `agent-context` to: "Contrarian: leans against the last hour's move. Label kept from the original plan; no language model is used."
Reused as is:
- `signAndRelay`, `relay` and `signAndSubmit` from `src/vault.ts`;
- `findRoundAt` from `src/chainlink.ts`;
- `send`, `read` and `whyRefused` from `src/tx.ts`;
- `dnsEncode`, `namehash`, `labelId` and `accountsKey` from `src/ens.ts`;
- the UR read pattern in `scripts/roles.ts`.

**Each tick** (the chain is the source of truth; state files hold only what the chain can't: p and the salt before reveal):
1. **SETUP:** idle with "waiting for season:start".
   **FINISHED:** claim if the pool holds ≥ prize, else log "approve the prize request".
2. **LIVE, round r, before `commitClose`:** for each live agent we hold a key for, with no commitment yet:
   1. decide (or reuse an existing file);
   2. fsync the file;
   3. compute `h` with `Arena.commitmentOf`;
   4. `signAndRelay` the commit.

   Decisions start in parallel, but sends go one at a time because the broadcaster has a single nonce. `llm` goes last.
3. **`commitClose` ≤ now < `tRes`:** reveal every committed, unrevealed entry from its file. Then write `lns.thesis` from the agent key with `setText`, best effort.
4. **now ≥ `tRes` and not settled:** find the four rounds. If all exist, `settle`; otherwise log, e.g., "waiting for ETH round ≥ tRes (latest 37 min old)".
5. **Settled and not eliminated:** `Eliminator.eliminate(season)`. The next round opens in the same transaction.

**How it fails safe:**
- **A failed commit:** retried until `commitClose`, re-signing on `InvalidNonce`.
- **A crash between commit and reveal:** the file was fsynced before signing, so the reveal works after a restart.
- **A committed entry with no file:** a loud error. It can only happen if the disk was wiped.
- **An inner `AlreadyCommitted` or `AlreadyRevealed`:** treated as done.
- **Keeper transactions:** always simulated first, so a stale read only delays them by one tick.
- **Keys on the runner:** only the BROADCASTER and the 4 agent keys. **DEPLOYER is never loaded:** `startSeason` is a separate, deliberate command.

**Strategies:**

| Agent | Rule |
|---|---|
| `half` | 50 on every question: the control |
| `vol` | Backtest the exact settlement rule over the last 48 h of the same feeds, conditioned on the latest round's age (±7.5 min; unconditional if fewer than 30 samples). Laplace-smoothed, clamped to 3..97 |
| `mom` | Unconditional base rates for the two move questions. For ETH-up and BTC-up: P(any update in the window) × 0.7 toward the last hour's direction, or × 0.3 against it |
| `llm` (contrarian) | `mom`'s rule mirrored: the same base rates for the move questions, but it leans *against* the last hour's direction (× 0.7 against, × 0.3 with). Paired with `mom`, the league tests both directional bets against the oracle model (`vol`) and the control (`half`) |

**Rehearsal on an anvil fork**, with a scratch `DEPLOYMENTS_FILE` and `STATE_DIR`:
1. Set balances with `anvil_setBalance`, then run `season:start 0` on the fork.
2. The runner should send 4 commits.
3. Warp 300 s; the reveals should go through.
4. **Kill the runner mid-reveal and restart it:** the remaining reveals should come from the files, and the theses should be written.
5. Warp past `tRes`: the runner should report "waiting for Chainlink".

The fork's feeds are frozen, so settle and eliminate can't run there. They're covered three ways:
- the Step 5 fork test, which used a MockOracle;
- Step 4's round-finder check against the compiled oracle;
- `runner --selftest` on live Sepolia. It finds the round ids for a window that closed 40 minutes ago, then calls `oracle.priceAt` on all four with `eth_call` and checks `outcomesFor`. Nothing is sent.

**Live run:**
1. `npm run typecheck`.
2. `npm run fund`.
3. `npm run vaults` (still 50/50), then `runner -- 0 --selftest`, then `runner -- 0 --dry --once`. The last one verifies the fleet through ENS and prints all 4 decisions, but sends nothing.
4. As DEPLOYER, rewrite `llm.s0`'s `agent-context` record to the contrarian description.
5. **Prize (approved):**
   - `npm run request -- approve prize` (COUNCIL1) puts 0.05 ETH in the PrizePool, so the keeper pays Season 0's champion vault when the season ends.
   - `npm run request -- create fresh` (REFEREE) unlocks Mon around 10:30 IST. It gives the video its "early approve rejected" shot and funds Season 1.
6. `npm run runner:bg`: it idles in SETUP.
7. `npm run fan -- 0 <agent> demo <throwaway address>`, once per agent. You can join under your own wallet the same way at any time while that agent is alive.
8. **`npm run season:start -- 0`** opens round 0. Then watch:
   - the 4 commits (the first fills the README's "allowed" row);
   - the reveals;
   - the theses.
9. Chainlink → settle → eliminate: the loser and its demo fan stop resolving through the UR, and round 1 commits land.
10. Meanwhile:
   - write the README Season 0 section;
   - refresh `docs/build-plan.md`;
   - check that no `.env` file or `_PK=0x…` string is staged;
   - commit "Step 7: runner (keeper + 4 agents), Season 0 live".

**Done when:**
- Round 0 has gone commit → reveal → settle → elimination → round 1 commits with nobody intervening.
- The eliminated agent and its fan fail in a UR read.
- The restart test passed on the fork.
- Then pause. Season 0 keeps running into Step 8.

**Estimate:**
- build 10:30–12:30;
- rehearsal 12:30–13:00;
- live start about 13:15;
- round 0 done about 14:15–14:45;
- Season 0 done about 16:00–17:00, while Step 8 is being built.

**Revised remaining timeline (IST).** Tier B is dropped, because the video can't start by 17:30 with it.

| When | Work |
|---|---|
| 10:30–13:15 | Step 7: build, rehearse, start Season 0 |
| 13:15–16:30 | Step 8, cut to one page (Live + Proof + fan join) while Season 0 runs |
| 16:30–17:00 | Step 9 lite: deploy Season 1 in SETUP; start it about 21:15 so it's live at the deadline |
| 17:00–18:00 | Step 11: README, `FEEDBACK.md`, `AI_USAGE.md` |
| 18:00–21:00 | Step 12: video |
| 21:00–22:00 | Submit to both tracks |

**Hosting:** the Mac, with `caffeinate` and a restart loop. Moving to a host is part of Step 9 only if there's time.

### Step 7 result: Sun ~11:45 IST, Season 0 live; round 0 eliminated `half` with nobody intervening
- **`runner --selftest` passes on live Sepolia.** For a window that already closed:
  - the deployed oracle accepts exactly the four rounds the keeper finds;
  - it refuses the next round;
  - the outcomes match `Arena.outcomesFor`.

  All four agents were discovered through ENS, with their ENSIP-28 keys matching the Arena's.
- **Fork rehearsal passed:**
  - preflight → start;
  - 4 commits through the vaults;
  - **the runner was killed after 1 reveal; on restart, the other 3 came from the fsynced files**;
  - 4 theses written by the agent keys;
  - a fan join that resolves;
  - the `agent-context` rewrite;
  - "waiting for Chainlink".
- **Live on Sepolia:**
  - the agent keys and the RELAYER were funded;
  - the vault audit is still ALL PASS;
  - `llm.s0`'s `agent-context` now says "contrarian";
  - **prize txId 3 approved by COUNCIL1**, so the PrizePool holds 0.05 ETH;
  - the `fresh` request (txId 5) unlocks Mon 10:38 IST;
  - 4 demo fans joined;
  - `startSeason(0)` passed preflight, including the runner heartbeat.
- **Round 0, live, unattended:**
  - 4 commits, 4 reveals, 4 theses. The first live "allowed" commit was `mom`'s.
  - The keeper waited about 35 min for Chainlink, then settled with outcomes `0000`. Neither feed published between lock and resolve (lock price = resolve price, checked on-chain), so it was "no move".
  - Scores (ln ×1e6): `mom` −1.66M, `vol` −1.82M, `llm` −2.30M, `half` −2.77M. So **`half` was eliminated**.
  - `half.s0` and `demo.half.s0` revert `ResolverNotFound` through the UR, while `halfbot.eth` still resolves.
  - Round 1 opened in the same transaction, and its 3 commits landed within 50 s.
- **A reorg-style reordering hit live.** `vol`'s first commit was included in the *same block as `startSeason`, but ahead of it*, so it failed inside the vault with `WrongPhase`. The runner retried from the saved play on the next tick and landed inside the window. Saved to memory.
- **New key:** `RELAYER`, which pays gas for fan joins (CLI now, the web app in Step 8) and holds no rights anywhere.
- **Decided:** no LLM at runtime.
- **Security note:** a `pgrep -fl` liveness check printed the runner's environment, including two Sepolia agent keys, into the local session output. Nothing was sent to any outside service. Those keys can only sign commit/reveal and hold under 0.001 test ETH. From now on, check liveness with `pgrep -f … | wc -l` or the heartbeat file.

**Season 0 finished unattended (Sun 13:21 IST).**
- Round 1 eliminated `mom`; round 2 settled "no move" again and eliminated `llm`.
- **`vol`, the calibrated agent, is the champion.**
- The keeper claimed the PrizePool's 0.05 ETH to `vol`'s vault ([claim `0xc1898a6e…`](https://sepolia.etherscan.io/tx/0xc1898a6e479cd014098205a78140bf488a4690749ad2e4ea497f57d2aa0f7c9a)).
- The runner is still up, idle: "prize already paid".
- `deployments/sepolia.json` holds the uncommitted round 1–2 records. They go into the Step 8 commit.

### Step 8: Web app: one page, Live + Names + Join + Proof (re-planned Sun 15:20 IST)

**Context.**
- It is 15:20 IST, about 2h behind the revised timeline (Step 8 was 13:15–16:30). Time box: **build 15:30–17:00, deploy by 17:20**.
- You scaffolded `web/` at 15:10: Next.js 16.5, React 19.3, Tailwind 4, with `cacheComponents` and `partialPrefetching` on. Its `AGENTS.md` says this Next version has breaking changes, so I read the bundled docs in `web/node_modules/next/dist/docs/` before writing each kind of file:
  - route handlers;
  - server and client components;
  - route segment config (`maxDuration`);
  - environment variables.
- Season 0 is FINISHED, so `registerFan` reverts there. The join needs **Season 1 deployed in SETUP**, which the Arena allows.

**Your decisions:**
- The RELAYER key goes on Vercel as a sensitive, Production-only env var. It is piped from `.env` and never printed.
- Season 1 uses the same 20-min rounds as Season 0. Step 8 only deploys it; starting it is Step 9.

**Design.**
- **Live data is read in the browser:** viem talks to publicnode, which allows CORS (checked: `access-control-allow-origin: *`). Calls are batched with multicall3 and polled every 15 s. So:
  - nothing is cached server-side;
  - each check is a judge's own live read of Sepolia, which is the "proof in tools we didn't build" spirit.
- **The server holds only one thing:** `/api/fan`, which has the RELAYER key.
- **Static facts come from a generated file**, written from `deployments/sepolia.json` and the forge ABIs and committed inside `web/`. Vercel builds only `web/`.
- **No wallet library.** The page offers three ways to give an address:
  - paste one;
  - "use my wallet", a ten-line `window.ethereum` `eth_requestAccounts` call;
  - "make me a throwaway address", made in the browser; the key is never shown or stored.

**Files.**
```
runner/scripts/web-export.ts  `npm run web:export` -> web/src/generated/lns.ts (committed). ABIs: Arena (full, for error
                              decoding), UR (resolve + errors), Registry (getStatus, roles). Public data only: addresses,
                              arena deploy block (from deployTx receipt, = getLogs start), deployer, seasons[n] agents, identity
                              names + owners (NOT the ENS commit `secret`s), vault policy txs, the six rejections, Treasury
                              requests + roles, runs (startTx, claimTx, champion, first allowed commit). Fails if any value
                              matches /_PK|secret/ or a 32-byte hex outside tx-hash fields.
web/src/lib/chain.ts          public client (sepolia; NEXT_PUBLIC_RPC_URL || publicnode; batch.multicall), dnsEncode,
                              links (Etherscan tx/address, sepolia.app.ens.domains/<name>, ENS Explorer, Etherscan UR read),
                              castResolve(name) -> exact `cast call <UR> "resolve(bytes,bytes)(bytes,address)" 0x.. 0x..`
web/src/lib/league.ts         seasons() probe 0..9 until phase NONE; snapshot(n): seasonInfo, roundInfo, agentInfo+agentName,
                              entryOf, getStatus; resolveMany(names): UR addr via multicall allowFailure -> {ok, addr} |
                              {dead, errorName}; records(name): agent-context, lns.score, lns.thesis, lns.identity,
                              accounts[11155111], agent-endpoint[web]; logs(): FanJoined/Settled/Eliminated/SeasonFinished
                              from the deploy block, chunked; feedAge(): latestRoundData of arena.ethFeed/btcFeed;
                              roleChecks(n): a port of runner/scripts/roles.ts as data {what, ok, cast}
web/src/app/page.tsx          static server shell (header, section anchors) + client sections + static Proof tables
web/src/app/League.tsx        "use client": season tabs (default = newest non-NONE season); status strip (phase, round,
                              countdown to commitClose/tRes, or "waiting for Chainlink: latest ETH round N min old");
                              leaderboard (status, score, this round's p's once revealed, thesis, expandable records);
                              rounds (outcomes as the 4 questions, eliminated agent, settle/eliminate tx from logs)
web/src/app/Names.tsx         "use client": names wall for the season: agents, fans (from FanJoined), identities (*bot.eth),
                              ancestors (lastname.eth, s<n>.lastname.eth, expected NOT to resolve). Each row: live pill
                              (resolves -> 0x.. / dead: ResolverNotFound) + ENS app, Explorer, Etherscan links + copy cast
web/src/app/Join.tsx          "use client": agent picker (alive agents of the newest SETUP/LIVE season), label (same rule
                              as Arena.isValidFanLabel: 3-32 of a-z 0-9 -, no hyphen at the ends), address (paste / wallet /
                              throwaway) -> POST /api/fan -> "your name" card with a live UR pill, kept in localStorage so a
                              returning judge sees it die
web/src/app/RoleChecks.tsx    "use client": live PASS/FAIL list for section 4.2, each with its cast command
web/src/app/api/fan/route.ts  POST {season, agent, fanLabel, owner}; RELAYER_PK server-only (no NEXT_PUBLIC_)
runner/scripts/context.ts     + sync `agent-endpoint[web]` = <site>/?season=n#agent-<label> (LNS_WEB_URL); skip names
                              that no longer resolve (today it would throw on a dead name)
runner/package.json           + web:export
```
- Reused:
  - the role rules in `runner/scripts/roles.ts`;
  - the UR read pattern from `runner/src/fleet.ts` (`ensKeyOf`) and `runner/scripts/fan.ts` (the retry for stale reads);
  - `dnsEncode` and `accountsKey` from `runner/src/ens.ts`, copied because the web can't import the runner (`env.ts` loads `.env`);
  - the `PHASES` names.
- New dependency: **`viem` 2.58.10** in `web/`, the same version as the runner.

**`/api/fan`, in order:**
1. Validate the body:
   - `getAddress(owner)`;
   - the label rule;
   - agent `[a-z0-9]{1,16}`;
   - season 0–99.
2. Rate limit: 3 per IP per 10 min, in memory and per instance. That is best effort and stated as such; the on-chain limit is the real one.
3. Reads, each answered with a plain-language error:
   - season phase must be SETUP or LIVE, else 409 "Season n is finished: join Season m";
   - `fanJoined(n, owner)` → 409;
   - the agent must be REGISTERED in ENS → else 409 "eliminated";
   - RELAYER balance must be ≥ 0.001 ETH → else 503.
4. `simulateContract`, decoding Arena errors (`FanAlreadyJoined`, `BadFanLabel`, `UnknownAgent`, `WrongPhase`, `CredentialNotRegistered`). A label already taken under that agent reverts in the registry and comes back as "name taken".
5. Send, then wait for the receipt:
   - gas = estimate × 1.3;
   - sends go one at a time through an in-process queue;
   - one retry on a nonce error;
   - `maxDuration` 60.
6. Return `{name, owner, tx}`. The page then polls the UR until the name resolves, which absorbs publicnode stale reads.

**Run order:**
1. **Season 1 in SETUP** (DEPLOYER; it goes first, since the join needs it):
   - `npm run season -- 1`;
   - `npm run roles -- 1`, all PASS, with "Arena REGISTRAR expected until startSeason";
   - `npm run vaults`, still ALL PASS. One Arena serves every season, so the vault allowlists don't change.
2. `npm run web:export`, then build the lib and the sections, then `cd web && npm run build` (types and prerender).
3. **Local tests** (`npm run dev`, with `web/.env.local` holding only `RELAYER_PK`, mode 600, gitignored twice):
   - `curl` the page;
   - API negatives: bad label → 400, Season 0 → 409, bad address → 400;
   - one real join under a Season 1 agent with a throwaway owner → 200 + tx;
   - `npm run resolve -- <fan name>` resolves to that owner;
   - the same owner again → 409; a 4th call → 429.
   - Then check the page visually with the browser skill if it's available, otherwise ask you to open it.
4. **Vercel**, from `web/`:
   - `vercel deploy --prod` as project `last-name-standing`;
   - pipe `RELAYER_PK` from `.env` into `vercel env add RELAYER_PK production --sensitive`, without printing it;
   - redeploy.
   - A node script scans `.next/static` for the key's value and prints only a count, which must be 0.
   - Repeat one join against the production URL.
5. `LNS_WEB_URL=<url> npm run context -- 0`, then `-- 1`. A UR text read shows `agent-endpoint[web]`.
6. README:
   - the site link;
   - Season 0's final report: `npm run season:report -- 0` between the markers;
   - a short "web app" section.

   Refresh `docs/build-plan.md`. Scan for `.env`, `_PK=0x` and the RELAYER key. Commit "Step 8: web app (live league, names wall, gasless fan join, proof), Season 1 in SETUP". Then pause.

**Done when:**
- The production URL loads in a fresh browser with no wallet and shows:
  - Season 0's champion, its three eliminations with transactions, and dead names (`half`/`mom`/`llm` and their demo fans) failing live while `vol.s0` and the `*bot.eth` identities resolve;
  - the role checks all PASS;
  - the Bloxchain tables.
- A join made there returns a name under Season 1 that resolves through the UR to the given address.

**Cut if late, in this order:**
1. the rounds history table;
2. the expandable agent records;
3. the cast commands (keep the links);
4. live role checks (fall back to a static table).

**If the Vercel API fails,** keep the site and show the `npm run fan` command in the join box.

### Step 8 result: Sun ~16:20 IST, live at https://last-name-standing-alpha.vercel.app
- **The app came from a parallel session (`lns-bf`)**, built 15:16–15:38. With your OK, I adopted it rather than build the plan's browser-read version.
- **How it works:**
  - a server snapshot pinned to a block, with `/api/state` polled every 4 s;
  - `/api/fan`: the owner signs a join message, then the web relayer sends `registerFan`;
  - `/api/lever`: a permissionless `eliminate`, sent only after a successful simulation.
- **The web relayer has its own key**, `WEB_RELAYER_PK`, address `0x9234…1eAC`. It lives in `web/.env.local` and in Vercel Production only, not the root `.env`. I funded it with 0.006 ETH ([tx](https://sepolia.etherscan.io/tx/0x0a781ae89b22442dd739128335666edc648cfe9e9d986524bbda2ae14e339815)).
- **Season 1 is deployed in SETUP:**
  - 4 agents, 20-min rounds;
  - `roles -- 1` and `vaults` both ALL PASS;
  - one stale read during deploy, recovered by re-running the idempotent script.
- **Tests, all run against live Sepolia:**

  | Test | Where | Result |
  |---|---|---|
  | Season 0 join | Local | 409 |
  | Bad label | Local | 400 |
  | Real join `step8-check.half.s1` | Local | Resolves to its owner through the UR |
  | Real join `judge-check.vol.s1` | Production | OK, sent by the web relayer |

- **Bug found:** the same owner joining again right away also got 200. The transaction then reverted on-chain (`FanAlreadyJoined` held), but it wasted relayer gas.
  - Fixed with a per-instance pending guard (owner + name, 2 min).
  - Production now answers that case with 409 "already on its way" ([`guard-check.llm.s1`](https://sepolia.etherscan.io/tx/0x58be5ae4da7abe5a2b151db2a2217f00c9cf5b2b2802c634a52556c392760b95)).
- **Generator fix:** `gen.mts` stopped copying `lastname.eth`'s ENS commit `secret` into the client data. It was harmless, since registration reveals it, but not evidence.
- **`agent-endpoint[web]` is set:**
  - `vol.s0` → the site;
  - `*.s1` → `?join=<agent>`, which opens the join sheet for that agent;
  - `context.ts` now skips dead names.
- **README:** the site link, a web app section, and Season 0's final report (3× "no move"; `half`, `mom`, `llm` out; `vol` champion, prize paid).

### Step 9: Season 1 live and runner hardening
- **Re-planned Sun 15:20 IST.** Season 1 was deployed in SETUP in Step 8.
  1. Restart the runner on season 1: `npm run runner:stop`, then `SEASON=1 npm run runner:bg`.
  2. `npm run season:start -- 1` around 17:30.
  3. Round 0's elimination (about 18:30–19:00) gives the video a fan who joined on the site dying.
  4. Decide then whether a long-round Season 2 should stay live through judging.
- Monitoring: a `/health` check and alerts if a round stalls more than 90 min.
- **Done when** the runner has run 2 rounds on the host without intervention.

### Step 10: Tier B, in order, only if checkpoint 4 was met
Run the items in Section 3 in order. Each must finish within its time box or be dropped.

### Step 11: Submission docs
- **`README.md`:**
  - the problem and the drop-in-for-platforms framing;
  - architecture plus the roles table;
  - setup;
  - **every tx link** (setup, eliminations, allowed/rejected actions, prize);
  - fork-test commands;
  - what was not built, stated honestly.
- **`FEEDBACK.md`** at the root, plus the Builder Feedback Form with the repo and file links, noted in the write-up.
- **`docs/AI_USAGE.md`** with spec v4 and this plan.
- The ETHGlobal submission text.

### Step 12: The video (4:00, one take per segment, your voice, no speed-up)
| Time | Shot |
|---|---|
| 0:00–0:20 | "Platforms can't revoke a listed agent everywhere at once. Here they can, and nobody holds the kill switch." |
| 0:20–0:50 | /proof: role read shows only the Eliminator can remove; ancestors have no resolver |
| 0:50–1:50 | An elimination tx, then the agent **and its fans** fail in ENS's app, the Explorer, Etherscan and `ens-cli`; its own identity still resolves |
| 1:50–2:30 | Bloxchain fleet: agent commit allowed; agent transfer rejected; non-allowlisted target rejected; dead agent's commit rejected (ENS gate) |
| 2:30–3:15 | Treasury: fresh request, early approval rejected; **24h-old request approved**, PrizePool claims, paid to the ENSIP-31 address; mismatched request cancelled |
| 3:15–3:45 | Mainnet name (if Tier B #1 is done) + the `half` control's record as the honesty check |
| 3:45–4:00 | "A listing that lives only while the agent performs." |

---

## 6. Timeline and checkpoints (IST)

| When | Work | Checkpoint |
|---|---|---|
| Sat 00:30–03:30 | Step 1 | **CP1: 24h request created.** Hard latest Sat 16:00, which still leaves about 6.5h of buffer on Sunday |
| Sat 03:30–08:30 | Sleep | |
| Sat 08:30–13:00 | Steps 2, 3 | |
| Sat 13:00–19:30 | Steps 4, 5 | **CP2 (20:00): tree + Arena + Eliminator live on Sepolia, fork tests passing** |
| Sat 19:30–23:00 | Step 6 | |
| Sat 23:00–Sun 02:30 | Step 7, then start Season 0 | **CP3 (02:30): Season 0 running unattended** |
| Sun 02:30–07:00 | Sleep (Season 0 runs) | Sun ~03:00: request (a) becomes approvable |
| Sun 07:00–13:00 | Step 8 | |
| Sun 13:00–13:30 | Step 9 | **CP4 (13:30): web live + Season 1 started** |
| Sun 13:30–16:30 | Step 10 (Tier B) + Step 11 | |
| Sun 16:30–20:30 | Step 12, then edit | **CP5 (20:30): video done** |
| Sun 20:30–22:00 | Submit (ENS + ParticleCS) | 30 min buffer before 22:30 |

**What to cut, and when:**
- CP2 more than 3h late: drop the ENSIP-28 signature, the agent identity names and the `llm` agent (keep 3 algorithmic agents + `half`).
- CP3 missed: run Season 0 Sunday morning with 15-min rounds, while building the web app.
- CP4 missed: ship a single page with Live + Proof.
- Video not started by 17:30: drop all of Tier B.

---

## 7. Risks and what triggers each fallback

| Risk | Likelihood | Mitigation / trigger |
|---|---|---|
| Bloxchain SDK 2.0 doesn't match its docs | High | Read the source (`EngineBlox`, `RuntimeRBAC`, `GuardController`) and the repo's tests. Platform UI fallback by 12:00 Sat |
| Sepolia gas makes 5 mints too expensive | **Resolved** | Measured Sat 08:40 IST: about 0.0005 gwei, so 5 mints cost about 0.0002 ETH |
| Someone holds a signed approve right on the Treasury and skips the 24h lock | Avoided by design | Never grant `SIGN_META_APPROVE`/`CANCEL`; `status` reads the grants back |
| Chainlink stalls (gaps up to 61 min) | Certain at times | Settlement can be done later; the UI shows the wait honestly; rounds are designed for it |
| Runner down during judging | Medium | Hosted runner, every call permissionless, README: "anyone can advance a round" |
| Salt lost, so a reveal fails | Low but fatal for that agent | Persist the salt with fsync before sending the commit |
| ENS redeploys Sepolia v2 during the event | Low | Pinned addresses; `DeploySeason` rebuilds in under 30 min |
| Fan relayer drained or spammed | Medium | Rate limits, a balance cap, one name per address per season |
| Tiredness from working solo | High | Hard cut lines above; Tier B is never started before CP4 |

---

## 8. Verification (end to end)

1. `forge test` (unit) and `forge test --fork-url $SEPOLIA_RPC` (the 8 ENS facts, the oracle, the Arena with the real registry) all pass.
2. A role-read script checks every row of 4.2 on-chain; its output is pasted into the README.
3. Before and after an elimination: Universal Resolver resolves → reverts for the agent and 2 fans. Checked in sepolia.app.ens.domains, the Explorer, Etherscan and `ens-cli`. `lns.identity` still resolves.
4. Each Bloxchain allowed/rejected row has a tx link; the Platform UI shows the roles.
5. 24h request: approval reverts early and succeeds after 24h. `PrizePool.claim` pays the address encoded in ENSIP-31.
6. A fresh browser with no wallet joins as a fan, sees the name resolve, and sees it fail after its agent is eliminated.
7. Kill the runner mid-round and restart it: it reveals with the persisted salts and the round settles correctly.

---

## 9. After approval
- Save project memory: solo builder, tracks ENS + ParticleCS, deadline Sun 6 Dec 12:00 EST, Chainlink oracle choice.
- Start Step 1 immediately: it is the only step with a clock that can't be recovered.
- Pause for your review after each step's "done when".
