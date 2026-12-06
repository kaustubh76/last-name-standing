# Web app plan: how the UI was designed (Sun 6 Dec 2026)

This is a condensed record of the plan this Claude Code session wrote, had independently reviewed, and got approved before writing
any UI code. It keeps every decision, and the reasons, from the approved plan. The shared step-by-step plan is
[`build-plan.md`](build-plan.md); this file covers how the web app was reasoned about.

## The ask, and the builder's decisions
**The builder's ask:** a "hookable", truly interactive UI with real UX that judges would score on usability and WOW, not a generic
dashboard. Judge the design hard before building, and get it reviewed.

**Decisions the builder made when asked (10:25 and 10:50 IST):**
1. **"Hookable" means both:** hook visitors first, then give builders real hooks (API, badge, snippets).
2. **Order:** the agents and keeper (Step 7) first; the UI built while Season 0 ran.
3. **The lever:** any visitor may trigger the permissionless elimination, relayed by the site, and the keeper should wait first.
4. **Layout:** a hybrid of the live ENS tree and a scoreboard.
5. **Seasons:** a short s1 for the video, then a long s2 for judging.
6. **Runner changes** go to the other session as a written handoff; this session touches only `web/`.

## The hook loop the UI is built around
| Beat | Experience |
|---|---|
| Trigger | "Lose the round, lose the name." Four agents hold ENS names; the worst one's name is deleted, and its fans' names die too |
| Action | Claim `you.<agent>.<season>.lastname.eth` in 30 seconds, with no wallet and no gas |
| Reward | Sealed forecasts open; the oracle race ticks; "if BTC doesn't tick by 12:45, half is out"; then anyone can pull the lever |
| Investment | Your name resolves in ENS's own app; the browser remembers it and tells you when it dies |
| Builder hook | The same truth as a JSON API, a live badge and a "refuse revoked agents" gate |

**Anti-generic rules:**
1. **Resolution is life.** Every dot on screen is a real Universal Resolver call.
2. **Show the chain, not a dashboard.** Names, hashes and transactions are the typography.
3. **Every claim carries a verify link.**
4. **Waiting is content.** Each wait shows what we're waiting for, when it's expected and who can act.
5. **One tap to take part.** Join, the lever and Try-it all work without a wallet.
6. **Honest copy.** Records are shown as stored; for example, `llm` is shown as the rule-based contrarian its own record says it is.

## What the independent review changed (before any code)
A separate planning agent reviewed the draft against the contracts and the live chain. Its changes:
1. **The "if it resolved now" projection is wrong on a 20-minute horizon.** It was replaced by an **oracle race**: per feed, whether
   the lock and resolve Chainlink rounds exist yet. With no tick between lock and resolve, the questions are *locked* as "no move", so
   the loser is often known before anyone settles.
2. **Settle and claim levers dropped:** the lever is eliminate-only.
   - The keeper settles within seconds.
   - Claiming from an empty pool burns a season's prize forever.
3. **A judge rarely sees a death live.** So the site has an honest **replay** built from the elimination's events, and auto-plays any
   death from the last 5 minutes.
4. **The free RPC is the single point of failure.** Every read is pinned to one block just behind the tip, with no archive reads.
   There are fallback transports, and the page only applies newer blocks.
5. **Only `ResolverNotFound` means dead.** Any other failure is "unknown".
6. **A fan's status must come from the Universal Resolver.** The fan registry still says REGISTERED after its agent dies.
7. **A fan join requires the owner's signature,** so nobody can spend someone else's one name per season. The relayer is a separate
   key from the runner's broadcaster, so the two never collide on nonces.
8. **`/proof` lists every role holder from `EACRolesChanged` logs,** not just the addresses we know.
9. **Honest copy** throughout.

**Found later, while building:**
- **Under a living agent, *any* subname resolves to `0x0`** through the agent's resolver. A zero address now means "no such name",
  never alive.
- **Every ENSv2 refusal decodes as `EACUnauthorizedAccountRoles(resource, roleBitmap, account)`**, and renewing a removed name
  reverts `LabelExpired`. `/proof`'s Try-it shows both.

## Architecture as built
- **Snapshot.** `GET /api/state` returns one snapshot at a pinned block:
  - the Arena logs;
  - one Multicall3 for game state, registry status and Chainlink;
  - one Multicall3 with a Universal Resolver `resolve` for every name;
  - one more for the identity names.

  It is memoised for 4 s and polled by the page every 4 s. The first paint is server-rendered.
- **Pages:**
  - `/`: the arena;
  - `/name/[name]`: agent dossier, fan card, tombstone with last words, identity, ancestor, any name;
  - `/proof`;
  - `/build`.
- **Writes:** `POST /api/fan` (signed, simulated, relayed), `POST /api/lever` (eliminate-only), `POST /api/try` (fixed attacks
  simulated with `eth_call`, nothing sent).
- **Public API:** `GET /api/v1/names/{name}` and `/badge.svg`.
- **Logic ported from the runner and contracts,** not imported, because those modules are Node-only: `dnsEncode`, the ENSIP-28 typed
  data, `findRoundAt`, the LogScore table and `outcomesFor`.
- **Generated at build time:** ABIs from `contracts/out`, plus evidence-only data from `deployments/sepolia.json`. The fleet itself is
  never hard-coded.

## How it was checked
- **Type check and production build** on every slice.
- **Every page rendered against live Sepolia,** with a screenshot of each.
- **A real fan joined through the production relayer** and resolved to its owner.
- **All six Try-it attacks** were refused on the live contracts.
- **Badges:** "live" for living agents, "revoked" for dead ones, "no such name" for unregistered subnames.
