# AI usage disclosure

Last Name Standing was built by one person working with **Claude Code** (Anthropic) as a coding agent, inside VS Code, from 3 to
6 Dec 2026.

## How the work was split
**The builder decided:**
- the concept and the ideation spec ([`spec-v4.md`](spec-v4.md));
- the tracks (ENS, ParticleCS/Bloxchain);
- the oracle (Chainlink round proofs rather than Pyth);
- every step's approval: the agent planned each step, then stopped for review before the next;
- the product decisions the agent asked about, such as what "hookable" should mean, the build order, a visitor-pullable lever, the
  home-page layout and the season schedule.

**The agent did:**
- **Wrote most of the code:** contracts and their tests, the TypeScript runner, and the Next.js web app.
- **Wrote the docs:** this file, the README sections, `FEEDBACK.md` and the submission draft.
- **Researched by reading source**, for example ENSv2's deployed branch and Bloxchain SDK 2.0's contracts.
- **Ran on-chain scripts on Sepolia** after each plan was approved.
- **Commissioned independent design reviews** from separate planning agents before writing code.

**Several sessions ran in parallel** on the last day:
- one built and ran the league (agents and keeper);
- one built the web app.

They coordinated through written handoffs, and each touched only its own folders.

## The plans and spec the build followed
- [`spec-v4.md`](spec-v4.md): the ideation spec the build started from.
- [`build-plan.md`](build-plan.md): the step-by-step plan, corrected against verified facts, with each step's result recorded as it
  landed.
- [`web-plan.md`](web-plan.md): how the web app was designed and reviewed.

## How you can check the agent's work
Nothing important depends on trusting the code's description of itself:
- **Every contract, role, record and refusal** is on Sepolia, with links in the [README](../README.md).
- **The live site's `/proof` page** re-checks each claim at the current block.
- **Tests:** `forge test` runs 58 tests, including fork tests against the live ENSv2 and Chainlink contracts.
- **The runner's audits** (`npm run roles`, `npm run vaults`) re-read every role on-chain.
