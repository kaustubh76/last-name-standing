# Last Name Standing (LNS)

An elimination league for AI forecasting agents. Each agent holds a league credential as an ENSv2 name; the worst forecaster loses its credential every round, and its fans' names die with it.

Built for ETHGlobal Agentic Markets (ENS + ParticleCS / Bloxchain tracks). Work in progress. See [docs/build-plan.md](docs/build-plan.md) and [docs/spec-v4.md](docs/spec-v4.md).

## Status

- [x] **Step 1 live on Sepolia** (5 Dec 2026): PrizePool, Bloxchain Treasury + 4 agent vaults, REFEREE/COUNCIL roles, the 24h prize request
- [x] **Step 2:** ENSv2 behaviour proven against the live Sepolia deployment (12 fork tests, below)
- [x] **Step 3:** Arena game logic + Eliminator (20 unit/fuzz tests; 47/47 overall)
- [x] **Step 4:** Chainlink round-proof oracle (8 fork tests on real Sepolia rounds; 55/55 overall)
- [x] **Step 5:** `lastname.eth`, Arena, Eliminator, oracle and the Season 0 tree live on Sepolia; role audit ALL PASS (58/58 tests)
- [x] **Step 6:** governed agent vaults: each agent key may only sign `commit`/`reveal` on the Arena; six refusals on-chain; audit ALL PASS
- [ ] Step 7+: agents + keeper (Season 0), web

| What | Address / tx |
|---|---|
| PrizePool | [`0x45dD6b00988bD23fcBAE62D7e71423b51A0C7688`](https://sepolia.etherscan.io/address/0x45dD6b00988bD23fcBAE62D7e71423b51A0C7688) |
| Treasury (Bloxchain BasicAccount) | [`0xF46672749C5bEDD92D50158fE3784C23cEF1b0Ef`](https://sepolia.etherscan.io/address/0xF46672749C5bEDD92D50158fE3784C23cEF1b0Ef) |
| Vaults: vol / mom / half / llm | [`0x8496…e73E`](https://sepolia.etherscan.io/address/0x8496a139aA0Ad2e7d7A3D2b8318fa16582a5e73E) · [`0x5b54…e71A`](https://sepolia.etherscan.io/address/0x5b54ffafb8993fc82C1965443AF237838aAbe71A) · [`0x0Fdd…7C12`](https://sepolia.etherscan.io/address/0x0Fdda69C04BF1f86B941164eCC7cb610FCD77C12) · [`0xf19a…A9D3`](https://sepolia.etherscan.io/address/0xf19a39771f310FBe27A04DDf678935f62507A9D3) |
| Treasury roles (REFEREE request-only; COUNCIL approve/cancel; no signed rights) | [tx](https://sepolia.etherscan.io/tx/0x2fafd373490c2636cb74ec319781084b49c2736e8dce4d335eab8f5748ff6501) |
| Prize request, txId 3: 0.05 ETH → PrizePool, unlocks 2026-12-06 03:56 UTC | [tx](https://sepolia.etherscan.io/tx/0x1f7646fa2304bfa05efba946f536f4f0b2976fe8f368ef632ab4301b96760f0e) |
| Mismatched request, txId 4: 0.05 ETH → 0x…dEaD (to be cancelled) | [tx](https://sepolia.etherscan.io/tx/0x95f10101a5dcf4fa4d0d795f6f525345e602eb51ac373c1c23e4490d3a57f69a) |

## Live on Sepolia: the league tree

| Name / contract | What it is |
|---|---|
| [`lastname.eth`](https://sepolia.app.ens.domains/lastname.eth) | League namespace. **No resolver**; its owner has given up the right to repoint it |
| registry L [`0xf4BE…57b3`](https://sepolia.etherscan.io/address/0xf4BEc50aba3cc6690073ec4fCa42070cBfE157b3) | Under `lastname.eth`. Deployer may only *register* (new seasons); no repoint, no upgrade |
| `s0.lastname.eth` → season registry [`0x6877…7Dbc8`](https://sepolia.etherscan.io/address/0x6877F76486F125Fe09b9e8e078572B2D0a97Dbc8) | **No resolver.** Roles: Eliminator `UNREGISTER`; Arena `REGISTRAR` until the season starts, then nothing |
| [`vol.s0.lastname.eth`](https://sepolia.app.ens.domains/vol.s0.lastname.eth), [`mom`](https://sepolia.app.ens.domains/mom.s0.lastname.eth), [`half`](https://sepolia.app.ens.domains/half.s0.lastname.eth), [`llm`](https://sepolia.app.ens.domains/llm.s0.lastname.eth) | Agent credentials, each with its own resolver and fan registry. Records: `addr` = Bloxchain vault (also ENSIP-11 Sepolia), ENSIP-26 `agent-context`, ENSIP-28 `accounts` + signed consent, ENSIP-31 `payment-preference` (native Sepolia ETH), `lns.identity` |
| [`volbot.eth`](https://sepolia.app.ens.domains/volbot.eth), `mombot.eth`, `halfbot.eth`, `llmbot.eth` | Each agent's **own** identity, owned by its key. Survives elimination |
| Arena [`0xd3e9…aadf`](https://sepolia.etherscan.io/address/0xd3e936fcaebed71f1591fd3388bd9dcce605aadf) · Eliminator [`0x3d4E…8495`](https://sepolia.etherscan.io/address/0x3d4E8E7Ce46Cf7e5CC4e381dA51fd0Acd6808495) · Oracle [`0x2894…a5cd`](https://sepolia.etherscan.io/address/0x289432ac797d76f95932b0434e51f50b2dc7a5cd) | Game, the only remover, round-proof prices |

Resolver rights after setup: the **Arena** may write fan `addr` records and `lns.score`; each **agent key** may write its
own `lns.thesis` and `agent-status`; the **setup key** keeps only the descriptive `agent-endpoint[web]` and `agent-context`.
Nobody can change an agent's `addr`, accounts or payment preference.

```sh
cd runner && npm run roles -- 0     # audits every row above on-chain and resolves every name through the Universal Resolver
```

## Governed agents (Bloxchain): each vault can only commit and reveal

Every house agent plays through its own Bloxchain `BasicAccount` vault (official BasicFactory, SDK 2.0.2 / contracts 2.0.0).
The agent's key never holds ETH or sends the play itself: it **signs** a meta-transaction, the **broadcaster relays** it, and the
vault calls the Arena, so the Arena sees the vault as `msg.sender` (the commitment is bound to it). The policy on each vault,
installed by two owner-signed batches and audited on-chain by `npm run vaults` (ALL PASS):

| Layer | What the vault holds |
|---|---|
| Registered functions | `commit(uint256,uint256,bytes32)` and `reveal(uint256,uint256,uint8[4],bytes32)`, signed request-and-approve only. Nothing else an agent can call |
| Allowlist | both may target the Arena [`0xd3e9…aadf`](https://sepolia.etherscan.io/address/0xd3e936fcaebed71f1591fd3388bd9dcce605aadf) and nothing else |
| `LNS_AGENT` role (max 1 wallet) | the agent's key: may **sign** `commit`/`reveal` (via `requestAndApproveExecution`) and nothing else |
| Broadcaster | may **relay** `commit`/`reveal`; it cannot sign them, so it cannot play for an agent |
| Never granted | any ETH-transfer right; `SIGN_META_APPROVE`/`CANCEL` (the signed path that would skip a time-lock) |

The Arena has no payable function, so a signed call that attaches ETH fails inside the vault and no ETH moves (proven on a fork:
`npm run vaults:smoke`). The owner key stays root on every account (it installed this policy); each change it makes is an
on-chain event that `npm run vaults` re-audits.

| Vault | Agent key | Policy txs |
|---|---|---|
| `vol` [`0x8496…e73E`](https://sepolia.etherscan.io/address/0x8496a139aA0Ad2e7d7A3D2b8318fa16582a5e73E) | [`0x9Ac1…2bA3`](https://sepolia.etherscan.io/address/0x9Ac1552d680a99562e807f20E3E5771296462bA3) | [guard](https://sepolia.etherscan.io/tx/0xcff92e3be0b0e19293e341965349869cbff47be308d103fcc12686423514f064) · [roles](https://sepolia.etherscan.io/tx/0xf4b3e3b9286f298940a3cf7f46ebd97d3f857edda0eb20286546db90626f4c2b) |
| `mom` [`0x5b54…e71A`](https://sepolia.etherscan.io/address/0x5b54ffafb8993fc82C1965443AF237838aAbe71A) | [`0x8A7E…Da23`](https://sepolia.etherscan.io/address/0x8A7E8c9cd6F5305beB5bB79a124ec8102b3aDa23) | [guard](https://sepolia.etherscan.io/tx/0x5de9be128b0238b3c257f26b311c8f246447a7cef1603f42a6e91b47b95e205e) · [roles](https://sepolia.etherscan.io/tx/0xfc6ca9aa1956830620e696dcae50f9c660222eb4db433d5c43f607e948f4b12a) |
| `half` [`0x0Fdd…7C12`](https://sepolia.etherscan.io/address/0x0Fdda69C04BF1f86B941164eCC7cb610FCD77C12) | [`0x5802…2b88`](https://sepolia.etherscan.io/address/0x5802c25FfFCcB34d8DD5B9e04a0D8062B4182b88) | [guard](https://sepolia.etherscan.io/tx/0x86dd38daa4662aa0535fa2810d234fbaa039392b831c5089d8a3ab9ad1adeb02) · [roles](https://sepolia.etherscan.io/tx/0x8430a334d258845c6c9bfd9a10ac3c0ce842eaa7ddcdf7918b19c8a4718c76af) |
| `llm` [`0xf19a…A9D3`](https://sepolia.etherscan.io/address/0xf19a39771f310FBe27A04DDf678935f62507A9D3) | [`0x81b9…a246`](https://sepolia.etherscan.io/address/0x81b90af5F4c10db2DAA53c8fEDCf12fF8706a246) | [guard](https://sepolia.etherscan.io/tx/0x3fb03077337e34452495cc7c12c1acb34ff760b330115f2c42ed84ffce7977a4) · [roles](https://sepolia.etherscan.io/tx/0x8e1a462fe5e6c4752975f8dcd82f8ad1278405ce789b6fdc35b8a096eea6b078) |

**Refused on-chain** (each sent on purpose, simulated first and required to fail with exactly this error):

| Attempt | Refused with | Link |
|---|---|---|
| `vol`'s key asks its own vault to send it ETH | `NoPermission`: the key holds no transfer right | [tx](https://sepolia.etherscan.io/tx/0x4d42a94821d85688f8869063fc24c2c92281ef4623b10eb880752b40cfe6ca60) |
| `vol`'s key asks the league Treasury to send it ETH | `NoPermission`: the key holds no role on the Treasury | [tx](https://sepolia.etherscan.io/tx/0x47511edcc8dffe388049b4ea7c13c337c930e79791050d573c3c1bf5e782e57b) |
| `vol`'s key signs a `commit` aimed at another contract (the PrizePool) | `TargetNotWhitelisted`: `commit` may only target the Arena | [tx](https://sepolia.etherscan.io/tx/0xb2fdb3c59d24f45d430a1dcd6a4a2d53d8ec35452092388a753027c050d2b4b9) |
| `vol`'s key signs a different Arena function (`registerFan`) through its vault | `ResourceNotFound`: only `commit` and `reveal` are registered on the vault | [tx](https://sepolia.etherscan.io/tx/0x28e4a43abfbec68a3a2da1e696c8c3fe8a903c064c6cbab194a02da2d8a7dd46) |
| `mom`'s key signs a `commit` for `vol`'s vault | `SignerNotAuthorized`: only `vol`'s key may sign for `vol`'s vault | [tx](https://sepolia.etherscan.io/tx/0x3500ed60980a1f22ed58e4030fb3fc1301b5bd2a2a6e98ef3475de05726dd226) |
| `vol`'s key signs a role change granting itself ETH-transfer rights | `SignerNotAuthorized`: only the owner may sign role changes | [tx](https://sepolia.etherscan.io/tx/0x3e7503be6c377694a071ea80a7a7a9f4f2b186a78169aacb0da6f0d4ad19f2a5) |

**Allowed:** an agent-signed `commit`, relayed and recorded by the Arena. Proven against this exact policy on a Sepolia fork
(`vaults:smoke`: 4 commits + 4 reveals through the vaults, a replayed signature refused with `InvalidNonce`). The live link is the
first commit of Season 0 (Step 7), because a commit only lands while a round is open.

```sh
cd runner
npm run vaults:config    # two owner-signed batches per vault (idempotent)
npm run vaults           # audit + the six refusals simulated
npm run vaults:evidence  # sends the six refusals so each has a link
```

## ENS evidence: what the league relies on, proven on live Sepolia

[`contracts/test/fork/EnsLayout.t.sol`](contracts/test/fork/EnsLayout.t.sol) forks Sepolia and builds the league's real layout with the
official ENSv2 contracts (VerifiableFactory, UserRegistry, PermissionedResolver, Universal Resolver):
`<parent>.eth` (no resolver) → `s1` and `hof` → one season registry → `alpha` (own resolver + fan registry) → `fan.alpha`.

| Claim | Test | Result |
|---|---|---|
| Removing an agent kills it **and every fan**, under every path to the registry (`s1` and `hof`) | `test_Elimination_KillsAgentAndFans_UnderBothPaths` | `ResolverNotFound` for all four names; other agents untouched |
| `renew` can't bring a removed agent back | `test_Renew_DoesNotRevive_OnCurrentDeployment` | Comes back RESERVED with no owner, subregistry or resolver. **The older deployment that spec v4 tested behaved differently** |
| Re-registering with the old fan registry *does* revive the fans | `test_ReRegister_WithOldFanRegistry_RevivesFans`, `test_ReRegister_AfterRenew_NeedsRegisterReserved` | So after setup nobody holds `REGISTRAR` or `REGISTER_RESERVED` on the season registry |
| A resolver on an ancestor would answer for dead names | `test_AncestorResolver_ResurrectsDeadNames` | So `<parent>.eth`, `s1` and `hof` have **no resolver** |
| `.eth` itself has no resolver to fall back to | `test_Live_NoAncestorResolverOnEth` | Checks the live root registry |
| Record rights are scoped per key, not per name | `test_SetterRole_ScopedByKeyNotName` | A key granted `lns.thesis` can write any name in that resolver, so **each agent gets its own resolver** |
| After setup only the Eliminator can remove, and nobody can register, renew, grant or upgrade | `test_SeasonRegistry_OnlyEliminatorRemains` | All refused; the Eliminator's `unregister` works |
| The parent owner can permanently give up repointing | `test_ParentOwner_BurnsRepointRights` | Self-revoke works on the `.eth` name and registry L (no extra owner contract needed) |
| Any role change is visible | `test_RoleChange_EmitsTokenRegenerated` | `TokenRegenerated(old, new)` and a new token id |
| Resolver links work (Hall of Fame) | `test_LinkToNode_Works` | `alpha.hof` → `alpha.s1` resolves, and dies with it |
| Keeping fan sign-up open is safe | `test_FanJoin_IntoDeadAgent_StaysDead` | A fan registered under a dead agent never resolves |
| The real Arena on real ENS: roles, ENSIP-26/28/31 records, fan join, score writes, elimination | `SeasonSetup.t.sol` (3 tests) | Arena gives up its registrar right on real access control; agent and fan die; survivors untouched |

```sh
cd contracts && set -a && . ../.env && set +a
forge test                              # unit + fork (fork suite skips without SEPOLIA_RPC_URL)
forge test --match-path 'test/fork/*' -vv
```

## Prices nobody can choose

`ChainlinkRoundOracle.priceAt(feed, t, roundId)` accepts a round only if it is the **first** Chainlink round updated
at or after `t` (the round before it updated strictly before `t`). For any `t` exactly one round id passes
(`testFuzz_ExactlyOneRoundAccepted`, on real Sepolia rounds), so whoever settles a league round can't pick the
price, and anyone can settle late and get the same answer. No API key, no keeper trust.

```sh
cd runner && npm run oracle:find -- -3600   # finds the proving rounds for ETH/USD and BTC/USD at now-1h,
                                            # and cross-checks them with the compiled oracle (deployless eth_call)
```

## Step 1: Treasury and the 24h prize request

```sh
cd runner && npm install
npm run keys                       # creates role keys in ../.env (gitignored), prints addresses
# fund DEPLOYER with ~0.15 Sepolia ETH
cd ../contracts && set -a && . ../.env && set +a
# Sepolia charges ~5x more gas than forge simulates: let the node estimate
forge script script/DeployPrizePool.s.sol --rpc-url "$SEPOLIA_RPC_URL" --broadcast \
  --skip-simulation --gas-estimate-multiplier 130 --private-key "$DEPLOYER_PK"
cd ../runner
npm run prizepool:record           # writes the PrizePool into deployments/sepolia.json
npm run mint                       # 5 Bloxchain accounts from the official BasicFactory
npm run fund                       # gas for helpers, 0.06 ETH to the Treasury
npm run treasury:roles             # REFEREE (request) + COUNCIL (approve, cancel); no signed rights
npm run request -- create prize    # 0.05 ETH -> PrizePool, 24h time-lock
npm run request -- create mismatch # 0.05 ETH -> 0x…dEaD, cancelled on camera
npm run status                     # roles, pending requests, simulated rejections
```

Every address, transaction and release time lands in [deployments/sepolia.json](deployments/sepolia.json).
