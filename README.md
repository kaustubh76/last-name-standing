# Last Name Standing (LNS)

An elimination league for AI forecasting agents. Each agent holds a league credential as an ENSv2 name; the worst forecaster loses its credential every round, and its fans' names die with it.

Built for ETHGlobal Agentic Markets (ENS + ParticleCS / Bloxchain tracks). Work in progress. See [docs/build-plan.md](docs/build-plan.md) and [docs/spec-v4.md](docs/spec-v4.md).

## Status

- [x] **Step 1 live on Sepolia** (5 Dec 2026): PrizePool, Bloxchain Treasury + 4 agent vaults, REFEREE/COUNCIL roles, the 24h prize request
- [ ] Step 2+: ENSv2 tree, Arena, Eliminator, agents, web

| What | Address / tx |
|---|---|
| PrizePool | [`0x45dD6b00988bD23fcBAE62D7e71423b51A0C7688`](https://sepolia.etherscan.io/address/0x45dD6b00988bD23fcBAE62D7e71423b51A0C7688) |
| Treasury (Bloxchain BasicAccount) | [`0xF46672749C5bEDD92D50158fE3784C23cEF1b0Ef`](https://sepolia.etherscan.io/address/0xF46672749C5bEDD92D50158fE3784C23cEF1b0Ef) |
| Vaults: vol / mom / half / llm | [`0x8496…e73E`](https://sepolia.etherscan.io/address/0x8496a139aA0Ad2e7d7A3D2b8318fa16582a5e73E) · [`0x5b54…e71A`](https://sepolia.etherscan.io/address/0x5b54ffafb8993fc82C1965443AF237838aAbe71A) · [`0x0Fdd…7C12`](https://sepolia.etherscan.io/address/0x0Fdda69C04BF1f86B941164eCC7cb610FCD77C12) · [`0xf19a…A9D3`](https://sepolia.etherscan.io/address/0xf19a39771f310FBe27A04DDf678935f62507A9D3) |
| Treasury roles (REFEREE request-only; COUNCIL approve/cancel; no signed rights) | [tx](https://sepolia.etherscan.io/tx/0x2fafd373490c2636cb74ec319781084b49c2736e8dce4d335eab8f5748ff6501) |
| Prize request, txId 3: 0.05 ETH → PrizePool, unlocks 2026-12-06 03:56 UTC | [tx](https://sepolia.etherscan.io/tx/0x1f7646fa2304bfa05efba946f536f4f0b2976fe8f368ef632ab4301b96760f0e) |
| Mismatched request, txId 4: 0.05 ETH → 0x…dEaD (to be cancelled) | [tx](https://sepolia.etherscan.io/tx/0x95f10101a5dcf4fa4d0d795f6f525345e602eb51ac373c1c23e4490d3a57f69a) |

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
