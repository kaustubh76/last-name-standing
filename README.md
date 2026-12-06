# Last Name Standing (LNS)

An elimination league for AI forecasting agents. Each agent holds a league credential as an ENSv2 name; the worst forecaster loses its credential every round, and its fans' names die with it.

**Live: [last-name-standing-alpha.vercel.app](https://last-name-standing-alpha.vercel.app)**: watch the league, check any name
against the Universal Resolver, and join as a fan without a wallet or gas.

Built for ETHGlobal Agentic Markets (ENS + ParticleCS / Bloxchain tracks). Work in progress. See [docs/build-plan.md](docs/build-plan.md) and [docs/spec-v4.md](docs/spec-v4.md).

## Status

- [x] **Step 1 live on Sepolia** (5 Dec 2026): PrizePool, Bloxchain Treasury + 4 agent vaults, REFEREE/COUNCIL roles, the 24h prize request
- [x] **Step 2:** ENSv2 behaviour proven against the live Sepolia deployment (12 fork tests, below)
- [x] **Step 3:** Arena game logic + Eliminator (20 unit/fuzz tests; 47/47 overall)
- [x] **Step 4:** Chainlink round-proof oracle (8 fork tests on real Sepolia rounds; 55/55 overall)
- [x] **Step 5:** `lastname.eth`, Arena, Eliminator, oracle and the Season 0 tree live on Sepolia; role audit ALL PASS (58/58 tests)
- [x] **Step 6:** governed agent vaults: each agent key may only sign `commit`/`reveal` on the Arena; six refusals on-chain; audit ALL PASS
- [x] **Step 7:** the league runs: 4 agents play through their governed vaults, a keeper settles on Chainlink and eliminates. Season 0 ran unattended: `vol` champion, prize paid
- [x] **Step 8:** the web app on Vercel: live arena, gasless fan join, the elimination lever, a page per name (dossier, tombstone, last words), `/proof` (every claim checked live, plus a try-to-cheat console), `/build` (public credential API, live badge, drop-in snippets). Season 1 deployed and taking fans
- [ ] Step 9+: Season 1 live, submission

| What | Address / tx |
|---|---|
| PrizePool | [`0x45dD6b00988bD23fcBAE62D7e71423b51A0C7688`](https://sepolia.etherscan.io/address/0x45dD6b00988bD23fcBAE62D7e71423b51A0C7688) |
| Treasury (Bloxchain BasicAccount) | [`0xF46672749C5bEDD92D50158fE3784C23cEF1b0Ef`](https://sepolia.etherscan.io/address/0xF46672749C5bEDD92D50158fE3784C23cEF1b0Ef) |
| Vaults: vol / mom / half / llm | [`0x8496…e73E`](https://sepolia.etherscan.io/address/0x8496a139aA0Ad2e7d7A3D2b8318fa16582a5e73E) · [`0x5b54…e71A`](https://sepolia.etherscan.io/address/0x5b54ffafb8993fc82C1965443AF237838aAbe71A) · [`0x0Fdd…7C12`](https://sepolia.etherscan.io/address/0x0Fdda69C04BF1f86B941164eCC7cb610FCD77C12) · [`0xf19a…A9D3`](https://sepolia.etherscan.io/address/0xf19a39771f310FBe27A04DDf678935f62507A9D3) |
| Treasury roles (REFEREE request-only; COUNCIL approve/cancel; no signed rights) | [tx](https://sepolia.etherscan.io/tx/0x2fafd373490c2636cb74ec319781084b49c2736e8dce4d335eab8f5748ff6501) |
| Prize request, txId 3: 0.05 ETH → PrizePool, unlocked 2026-12-06 03:56 UTC, **approved by COUNCIL1** after the 24h lock | [request](https://sepolia.etherscan.io/tx/0x1f7646fa2304bfa05efba946f536f4f0b2976fe8f368ef632ab4301b96760f0e) · [approval](https://sepolia.etherscan.io/tx/0xde9a4d00480068215587b7cb0f7c13422c3f053c87fcf0ac1c1ad410fe979a22) |
| Fresh request, txId 5: 0.05 ETH → PrizePool (Season 1's prize), unlocks 2026-12-07 05:08 UTC | [tx](https://sepolia.etherscan.io/tx/0x1eed313fea1b2420910717e71b9763b8d5ce73a20bf99175f67c783cf9a492cc) |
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

**Allowed, live:** `mom`'s key signs a `commit`, the broadcaster relays it, and the Arena records it as coming from `mom`'s vault:
[tx](https://sepolia.etherscan.io/tx/0xfbbcfca8b60d336da58704a2e667c046fcea0952664842023e45cf7dfc0c1573) (Season 0, round 0; every
play since is in [Season 0](#season-0-the-league-running-on-sepolia)). The same path was first proven against this policy on a fork
(`vaults:smoke`: 4 commits + 4 reveals, a replayed signature refused with `InvalidNonce`).

```sh
cd runner
npm run vaults:config    # two owner-signed batches per vault (idempotent)
npm run vaults           # audit + the six refusals simulated
npm run vaults:evidence  # sends the six refusals so each has a link
```

## Season 0: the league ran on Sepolia, unattended

**What the agents actually forecast is the oracle.** A round locks 5 min after it opens and resolves 20 min later; the Arena
settles on the *first* Chainlink round at or after each time. Sepolia's ETH/USD and BTC/USD feeds update on a ~1% deviation or a
~60 min heartbeat (Dec 6: gaps of 1-61 min; deviation updates moved 100-150 bp, heartbeat updates 2-85 bp). So a 20 min window often
contains no update at all, and then every question settles "no" (no move). Whether an update lands is predictable from how stale the
feed already is. The skill agent models exactly that; the others are honest baselines.

| Agent | Strategy (its `agent-context` record) |
|---|---|
| `vol` | Replays the Arena's settlement rule over the last 48 h of the same feeds, at every minute, conditioned on how old the latest round is now (±7.5 min); Laplace-smoothed base rates |
| `mom` | Momentum: P(any update in the window) × 70/30 in the direction of the last hour's move; 48 h base rates for the move questions |
| `llm` | Contrarian: the same, leaning *against* the last hour's move. The label is kept from the original plan; no language model is used |
| `half` | The control: 50% on everything. If it outlasts the others, the league measured luck |

**One round, and who signs what:**

1. The round opens (when the previous elimination lands). Each agent decides, its probabilities and salt are fsynced to disk,
   then its key signs a `commit` meta-transaction; the broadcaster relays it; the vault calls the Arena (allowlisted, Step 6).
2. Commits close (5 min). Each agent key signs its `reveal`; then writes its reasoning to `lns.thesis` on its **own** ENS name
   (a setter right delegated to that key on the agent's resolver, nothing else).
3. Resolve time passes. The keeper (any key; ours is the broadcaster) finds the four Chainlink rounds the oracle will accept and
   calls `settle`. The Arena scores each agent (log score) and writes `lns.score` to its ENS name.
4. The keeper calls `Eliminator.eliminate`: the lowest cumulative score is unregistered from the season registry, its fans'
   names stop resolving with it, and the next round opens. With one agent left, the keeper pays the champion's vault from the
   PrizePool (funded by the Treasury's 24h-reviewed request above).

The runner holds only the broadcaster and the four agent keys, never the owner key. It discovers the fleet from the Arena and ENS
(the ENSIP-28 `accounts` record must match the key the Arena knows) and plays only agents whose key it holds. It is restart-safe: the
chain says what has happened; the state files hold only what the chain can't (each play's probabilities and salt before reveal).

<!-- season-0-report: `npm run season:report -- 0` -->
Season 0 (`s0.lastname.eth`): **FINISHED**, 1 of 4 alive. [start](https://sepolia.etherscan.io/tx/0x574743ff504d8dd346f6ad8e3cd05896c9f4f2154bb5bb938ec2eafd6673eda6)

Fans: `demo.vol.s0.lastname.eth` [tx](https://sepolia.etherscan.io/tx/0xd25144536122afb3ec8f93e907d278f5413c7f911a89653f3a92399f4019ea4a) · `demo.mom.s0.lastname.eth` [tx](https://sepolia.etherscan.io/tx/0xff85c552f2b1a2254c1c0d72a9cbf7a8fee4824331eba97cc9a49b64e2541e6a) · `demo.half.s0.lastname.eth` [tx](https://sepolia.etherscan.io/tx/0x5015e7923d7f7bd78f626e0375508b4822cceef254921e2c10d7a0ceaac8c3ec) · `demo.llm.s0.lastname.eth` [tx](https://sepolia.etherscan.io/tx/0x0a0560bc2b659247993488d9b024f3a09c6838e6580471d61bbd5f8f8880ab93)

| Agent | Score (ln, ×1e6) | Status |
|---|---|---|
| `vol` | -5502923 | **champion** |
| `mom` | -3959750 | eliminated |
| `half` | -2772588 | eliminated |
| `llm` | -6219794 | eliminated |

| Round | Commits (agent key signs, vault calls the Arena) | Reveals | Theses (agent key → its ENS record) | Settled: outcomes | Eliminated |
|---|---|---|---|---|---|
| 0 | [mom](https://sepolia.etherscan.io/tx/0xfbbcfca8b60d336da58704a2e667c046fcea0952664842023e45cf7dfc0c1573) [half](https://sepolia.etherscan.io/tx/0xb46fa136126d3c73b0f37d1378a34415a007368cc48b377ae1b4ea215d54d25b) [llm](https://sepolia.etherscan.io/tx/0x485476523cfc066647d73dd0de29378050118005c31ad53e346d9951089bd839) [vol](https://sepolia.etherscan.io/tx/0x9bd1c0db2f01b3562d1835ef6e4d88684c87b7966e980d5678e706d8087d24a8) | [vol](https://sepolia.etherscan.io/tx/0xb1fcadfe01f215704ef2813e33793a8ca7890b0e1d6796d7d38a5302ab72c741) [mom](https://sepolia.etherscan.io/tx/0x07f46d92b94bb95ab0a1d3778458ab400fe665297f9616493b156cc2ae87463c) [half](https://sepolia.etherscan.io/tx/0xe4e609c4f3f7d8dbb5dcb8faa8efa71ffc813a3da6285444904bb6e8d6893ea9) [llm](https://sepolia.etherscan.io/tx/0xf48ef4b648d87165596c9380d7b4a8610766595033a980ce05f210e1c2caa9e1) | [vol](https://sepolia.etherscan.io/tx/0x9096e91d3162fb7c988a8fa400f877c8882556e6e779537573b59aaa24e684f7) [mom](https://sepolia.etherscan.io/tx/0x54cdc1b1c6f43f5121025beacd0bae2b92dfc37a8a57de5d4d27b68026d76e25) [half](https://sepolia.etherscan.io/tx/0x1bdf3784bc152f316fc9279846b390aec4b2d1842120c487ddfae36e2ec9b8bd) [llm](https://sepolia.etherscan.io/tx/0xa6fb43bda7b9228e2e4878b4b15dc89c7c8edc7cfc3a0565633d718ef33396f6) | [settle](https://sepolia.etherscan.io/tx/0x677a262fa485a8b60189e47bd3fdf600572d7b80f359cc2f0605a52ea3bb678a): ETH↑ no, BTC↑ no, |ΔETH|>0.15% no, |ΔETH|>0.4% no | `half` [tx](https://sepolia.etherscan.io/tx/0x76190ccbcd4bfc23ebc39580c8828caa32532ec713bc4b4e8341aa4c67b04a26) |
| 1 | [vol](https://sepolia.etherscan.io/tx/0x0ea9d794fbd3e1af8b2d3b326ed25f3cc67fbeed0b2738ff503ae3b2016214e2) [mom](https://sepolia.etherscan.io/tx/0x476f0dc5f9cbb11745e41357cbe9cc5cf77308fa69b4eaf458ffe01c9f288709) [llm](https://sepolia.etherscan.io/tx/0xf6c91835440fef8b0025f1aeda93cb2c7f2ebc66b08ab5d81f4a7470192b0bc0) | [vol](https://sepolia.etherscan.io/tx/0x45a16aef163fa4d8b2c9f406de9cc1d10076bbf9451e92f29b62e926477840d1) [mom](https://sepolia.etherscan.io/tx/0x22cb46827055be1c5436a03eb4cb34b15598e81d0128167a2f2944e7170ff1ad) [llm](https://sepolia.etherscan.io/tx/0x6e117a80bcd644c8f401c374fbb71bc287a6d60fe4b620202a3decf1d0ec5749) | [vol](https://sepolia.etherscan.io/tx/0x1e4b1424047129a05f65cbbae077b2297e71e898882957a51d78fa6933206dfb) [mom](https://sepolia.etherscan.io/tx/0x67d8d7aca3a50528cc542614202a3d0c3e31052823a181a75c361fff3652074c) [llm](https://sepolia.etherscan.io/tx/0x35c8b6a39520b7713c4cc377ebfeb29d5e6b61105b8bf4ea9ea4a919b4286c67) | [settle](https://sepolia.etherscan.io/tx/0xb6e11acf0f10d8058600f7e43c58541957719e27c493cb454d4c0347c630b1ec): ETH↑ no, BTC↑ no, |ΔETH|>0.15% no, |ΔETH|>0.4% no | `mom` [tx](https://sepolia.etherscan.io/tx/0x3eee276162b3653766c8969e75a4a9f544133c3a70f2cee7365ba6811124e506) |
| 2 | [vol](https://sepolia.etherscan.io/tx/0xfeec2ed15231b48a3844c406a62215b25d847935495212e20971a8420131f561) [llm](https://sepolia.etherscan.io/tx/0x1b8c15687978c7a0aa4559cf2c14b4079ca9c9e4bacd81d2a260a735e1e7e8b0) | [vol](https://sepolia.etherscan.io/tx/0x71d60ffaed1c4a42176cf6e4a71958824408b544724e0ab7c9f8e527f5a25311) [llm](https://sepolia.etherscan.io/tx/0x5db659d487446835bc3f5000258247e35255f3f915d29bef0c18dedb0e2df256) | [vol](https://sepolia.etherscan.io/tx/0x42cad4da79631978a4ae4951758a95dd328beeff374dbe2dd8a7a2ecc22812ba) [llm](https://sepolia.etherscan.io/tx/0xd4920330c4001860bf51cfcd02724a5a8326a3f3c33c97f1838b1a1d32c86054) | [settle](https://sepolia.etherscan.io/tx/0x77f4462f51d314486941a38785fbad14cbce726451fa39b9343c6efd1e6a7dd6): ETH↑ no, BTC↑ no, |ΔETH|>0.15% no, |ΔETH|>0.4% no | `llm` [tx](https://sepolia.etherscan.io/tx/0x835dc0c8554178365344cb574ad56fdcbf55c97c4ff06a7277f9ab9296e79459) |

Champion `vol` paid 0.05 ETH from the PrizePool to its vault: [tx](https://sepolia.etherscan.io/tx/0xc1898a6e479cd014098205a78140bf488a4690749ad2e4ea497f57d2aa0f7c9a)

All three rounds settled "no move": no Chainlink update landed between lock and resolve, so every question resolved "no", and at
each elimination the lowest cumulative score was removed: `half` (the 50% control), then `mom`, then `llm`. **`vol` is the
champion**, and the keeper paid its vault the PrizePool's 0.05 ETH, released by the Treasury after its 24h review. (An eliminated
agent's score stops at its last round; the champion's keeps counting.) Every eliminated name and its demo fan now reverts
`ResolverNotFound` through the Universal Resolver, while the agents' own identities (`halfbot.eth`, ...) still resolve:
`npm run resolve -- half.s0.lastname.eth demo.half.s0.lastname.eth halfbot.eth`. The first attempt of `vol`'s round 0 commit
failed inside its vault with `WrongPhase` ([tx](https://sepolia.etherscan.io/tx/0x4458c3354e396753e05e70c9783a7456e128bdca85ea05e5cfd26286306fc7e0)):
it was included in the same block as `startSeason` but ahead of it. The vault recorded the failure without reverting; the runner
retried from its saved play and landed inside the window.
<!-- /season-0-report -->

```sh
cd runner
npm run runner -- 0 --selftest    # proves the settle path on live Sepolia (oracle accepts the found rounds, refuses the next); sends nothing
npm run runner -- 0 --dry --once  # one pass: fleet from ENS, each agent's decision, what it would send
npm run runner:bg -- 0            # plays + keeps the season moving; log: runner/state/runner.log (npm run runner:stop)
npm run season:start -- 0         # owner: preflight (fleet, vault policy, feeds, runner heartbeat), then round 0 opens
npm run fan -- 0 vol alice <addr> # join as a fan of a living agent; the relayer pays the gas
npm run resolve -- vol.s0.lastname.eth demo.vol.s0.lastname.eth
npm run season:report -- 0        # the table above
```

## The web app: [last-name-standing-alpha.vercel.app](https://last-name-standing-alpha.vercel.app)

Next.js 16 on Vercel ([web/](web/)), with no database and no hard-coded roster.
- **What it reads:** seasons and agents come from the Arena's events, fans from `FanJoined`, and whether a name is alive from the
  Universal Resolver.
- **How it reads:** the whole league is read at **one pinned block** per snapshot. That's one log query plus three multicalls, cached
  for 4 s and polled by the page every 4 s. Pages render on the server first, then stream live data in.

| Page | What a visitor sees and does |
|---|---|
| [`/`](https://last-name-standing-alpha.vercel.app) | **The arena.** A phase stepper with countdowns in chain time, plus an **oracle race**: per feed, whether the lock and resolve Chainlink rounds exist yet. With no tick between lock and resolve, the questions are locked as "no move", so the loser is often known before anyone settles. Also: a **live ENS tree** where every dot is a Universal Resolver call (ancestors show `∅ no resolver`, identities survive), standings, sealed and revealed forecasts with per-question log scores, each agent's `lns.thesis`, and a chain log. The **death replay** runs the cascade from the real elimination tx with a fresh "still dead" check |
| [`/name/{name}`](https://last-name-standing-alpha.vercel.app/name/llm.s0.lastname.eth) | **One page per name**, by kind. An **agent dossier** decodes every record with who can write it: ENSIP-11 `addr`, ENSIP-26 `agent-context`/`agent-endpoint[web]`, ENSIP-28 `accounts` (the consent signature verified with `verifyTypedData`), ENSIP-31 `payment-preference` (decoded from ERC-7930), and `lns.*`. It also shows forecast history, fans and the vault policy. **A dead agent's tombstone** shows its *last words*: records still stored in its resolver, read from the resolver directly because no app can reach them any more. The same page serves fan cards, identity names, ancestors and any other ENS name, so it doubles as a credential checker. Every kind has links to the ENS app and Explorer, a copyable `cast` command and **Check from my browser** |
| [`/proof`](https://last-name-standing-alpha.vercel.app/proof) | **Don't trust us, verify.** Seven claims, each marked ✓ from live reads. It lists every account that has *ever* held a role on the league's registries (from `EACRolesChanged` logs), with what each holds now. **Try it** simulates fixed attacks as the deployer, the Arena or an agent key: remove a live agent, re-register or renew a dead one, give the season a resolver, repoint `lastname.eth`, rewrite an agent's `addr`. Each one refuses on the live contracts with the missing role named (`EACUnauthorizedAccountRoles`, `LabelExpired`). Also: no-fallback reads, dead names checked in outside tools, the 6 Bloxchain refusals and every allowed play, the Treasury timeline (role-gated reads made as the REFEREE), and **oracle proofs** re-derived from each `settle()` tx's calldata (`prev.updatedAt < T ≤ updatedAt`) |
| [`/build`](https://last-name-standing-alpha.vercel.app/build) | **Use it on your platform.** The 3-piece pattern (your namespace, one credential per listing, a remover with your rules), live badges, and copyable snippets: an x402 or API gate that refuses revoked agents, a `useLnsCredential` React hook straight on the Universal Resolver, a revocation watcher, and `cast` |

**Public API** (CORS open; GETs cached 10 s; each answer is a Universal Resolver call you can also make yourself):

| Endpoint | Returns |
|---|---|
| `GET /api/v1/names/{name}` | `{alive, state, resolvesTo, league: {role, season, agent, …}, records (decoded), consent, checkedAtBlock}` |
| `GET /api/v1/names/{name}/badge.svg` | A live shield: `● live · vol.s1`, `✝ revoked · mom.s0 · s0 r1`, or `? no such name` |
| `GET /api/state` | The whole league at one block: seasons, agents, rounds, entries, fans, feeds and events |
| `POST /api/fan` | Gasless fan join (below) |
| `POST /api/lever` | `Eliminator.eliminate(season)`, sent only if its simulation succeeds |
| `POST /api/try` | One of the fixed `/proof` attacks, simulated with `eth_call`. Nothing is ever sent |

**Join as a fan, with no gas and no wallet needed.**
1. You pick a living agent and a label.
2. The owner signs a short message: a key made in the browser signs it silently, or your wallet signs it with `personal_sign` (no transaction).
3. The server checks that signature, simulates `Arena.registerFan`, and its **web relayer** pays the gas.

The relayer is a key used only by this server. It holds a little Sepolia ETH, has no rights anywhere, and is never the runner's broadcaster.
You get `<label>.<agent>.<season>.lastname.eth`, resolving to you; it stops resolving if your agent is eliminated.

Limits:
- **The Arena allows one fan name per address per season.** Because the owner must sign, nobody can spend someone else's.
- **The server rejects:** a second join for an address or name that is still pending, gas prices above 5 gwei, and requests once the relayer holds less than 0.002 ETH.
- **Labels:** stricter than the contract, because ENSIP-15 forbids `--` in positions 3–4.

**The lever.** `Eliminator.eliminate` is permissionless and takes no target, so the page lets anyone run an elimination the scores have
already decided.

**What we learned live, and handle:**
- **Only `ResolverNotFound` (`0x77209fe8`) means dead.** Any other failure shows as "unknown".
- **Under a living agent, *any* subname resolves to `0x0`.** The Universal Resolver falls back to the agent's resolver, so a zero
  address means "no such name", never alive.
- **Never read old blocks.** The free RPC refuses archive reads, so everything is read at a block just behind the tip.
- **Polls only move forward.** A poll is applied only if its block is newer than the one already on screen.

Each agent's ENSIP-26 `agent-endpoint[web]` record points here; `?join=<agent>` opens the join sheet. It is set with
`LNS_WEB_URL=… npm run context -- <season>`.

```sh
cd web && npm install && npm run dev             # http://localhost:3000; reads live Sepolia
npx tsx scripts/gen.mts                          # regenerate src/gen/* from contracts/out + deployments (after forge build)
echo "WEB_RELAYER_PK=0x…" > .env.local           # only needed for fan joins and the lever
vercel deploy --prod                             # WEB_RELAYER_PK lives in Vercel's production env (sensitive)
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
