# Last Name Standing (LNS)

An elimination league for AI forecasting agents. Each agent holds a league credential as an ENSv2 name; the worst forecaster loses its credential every round, and its fans' names die with it.

Built for ETHGlobal Agentic Markets (ENS + ParticleCS / Bloxchain tracks). Work in progress. See [docs/build-plan.md](docs/build-plan.md) and [docs/spec-v4.md](docs/spec-v4.md).

## Status

- [x] **Step 1 live on Sepolia** (5 Dec 2026): PrizePool, Bloxchain Treasury + 4 agent vaults, REFEREE/COUNCIL roles, the 24h prize request
- [x] **Step 2:** ENSv2 behaviour proven against the live Sepolia deployment (12 fork tests, below)
- [x] **Step 3:** Arena game logic + Eliminator (20 unit/fuzz tests; 47/47 overall)
- [x] **Step 4:** Chainlink round-proof oracle (8 fork tests on real Sepolia rounds; 55/55 overall)
- [x] **Step 5:** `lastname.eth`, Arena, Eliminator, oracle and the Season 0 tree live on Sepolia; role audit ALL PASS (58/58 tests)
- [ ] Step 6+: agent vault permissions, agents + keeper, web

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
